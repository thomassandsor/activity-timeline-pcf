import { escapeHtml } from "./html";

/**
 * Formatting in notes: what a note may hold, and how it moves between plain text and HTML.
 * Everything is parsed in an inert document (DOMParser), so nothing in a note can run while it's cleaned.
 */

/** A note with any of these can't be edited without losing something, so it stays read-only */
const NOT_EDITABLE = "table,img,picture,svg,video,audio,iframe,object,embed,canvas,form,input,button,select,textarea,math";

/** Removed with everything in them */
const DROP = new Set([
    "SCRIPT", "STYLE", "HEAD", "TITLE", "META", "LINK", "BASE", "TEMPLATE", "NOSCRIPT", "IFRAME", "FRAME", "FRAMESET", "OBJECT", "EMBED", "APPLET",
    "FORM", "INPUT", "BUTTON", "SELECT", "TEXTAREA", "OPTION", "SVG", "MATH", "CANVAS", "AUDIO", "VIDEO", "SOURCE", "TRACK", "IMG", "PICTURE", "MAP", "AREA",
]);

/** Kept with their safe attributes when a note is opened for editing. Anything else is unwrapped to its content. */
const KEEP = new Set([
    "DIV", "P", "BR", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL", "SUB", "SUP", "UL", "OL", "LI", "A", "BLOCKQUOTE", "SPAN", "FONT",
    "H1", "H2", "H3", "H4", "H5", "H6", "PRE", "CODE", "HR",
]);

/** Unknown elements that start a line of their own; they become a div so the text keeps its lines */
const BLOCKS = new Set([
    "SECTION", "ARTICLE", "HEADER", "FOOTER", "ASIDE", "NAV", "MAIN", "FIGURE", "FIGCAPTION", "ADDRESS", "DL", "DT", "DD", "TR", "CENTER", "CAPTION", "TBODY", "THEAD", "TFOOT", "TABLE",
]);

/** Style properties a note may carry: the look of text and lines, never position or pictures */
const STYLE_ALLOWED = ["color", "background-color", "font-weight", "font-style", "font-family", "font-size", "line-height", "text-decoration", "text-align", "margin", "padding", "border", "list-style-type", "direction"];
const UNSAFE_CSS = /url\(|expression|javascript:|var\(|attr\(|image\(|@import|\\/i;

/** Colours offered in the editor. Highlights are light, so any text colour stays readable on them. */
export const TEXT_COLORS = [
    { key: "colorRed", value: "#c50f1f" },
    { key: "colorOrange", value: "#da3b01" },
    { key: "colorGreen", value: "#107c10" },
    { key: "colorBlue", value: "#0f6cbd" },
    { key: "colorPurple", value: "#7a50b0" },
    { key: "colorGrey", value: "#616161" },
] as const;
export const HIGHLIGHT_COLORS = [
    { key: "colorYellow", value: "#fff100" },
    { key: "colorGreen", value: "#9fd89f" },
    { key: "colorBlue", value: "#a9d3f2" },
    { key: "colorPink", value: "#f7c1cb" },
] as const;

function parse(html: string): Document {
    return new DOMParser().parseFromString(html, "text/html");
}

/** Only links that open a page, an email or a call */
export function safeHref(href: string | null | undefined): string | undefined {
    const value = (href ?? "").trim();
    return /^(https?:|mailto:|tel:)/i.test(value) ? value : undefined;
}

/** What someone typed in the link box, as a link: a bare address gets https://, an email address mailto: */
export function normalizeUrl(input: string): string | undefined {
    const value = input.trim();
    if (!value) return undefined;
    if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return safeHref(value);
    if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(value)) return `mailto:${value}`;
    if (/^[^\s]+\.[^\s]{2,}/.test(value)) return `https://${value}`;
    return undefined;
}

function cleanStyle(el: HTMLElement): void {
    const style = el.style;
    for (const name of Array.from(style)) {
        const allowed = STYLE_ALLOWED.some((p) => name === p || name.startsWith(`${p}-`));
        if (!allowed || UNSAFE_CSS.test(style.getPropertyValue(name))) style.removeProperty(name);
    }
    if (!style.cssText.trim()) el.removeAttribute("style");
}

function keepAttributes(el: HTMLElement): void {
    const tag = el.tagName;
    for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name === "style" || (name === "dir" && /^(ltr|rtl|auto)$/i.test(attr.value))) continue;
        if (tag === "A" && name === "href" && safeHref(attr.value)) continue;
        if (tag === "FONT" && name === "color" && /^[#\w(),.\s%]+$/.test(attr.value)) continue;
        if (tag === "OL" && ((name === "start" && /^\d+$/.test(attr.value)) || (name === "type" && /^[1aAiI]$/.test(attr.value)))) continue;
        el.removeAttribute(attr.name);
    }
    if (el.hasAttribute("style")) cleanStyle(el);
}

function rename(el: Element, tag: string): HTMLElement {
    const next = el.ownerDocument.createElement(tag);
    while (el.firstChild) next.appendChild(el.firstChild);
    el.replaceWith(next);
    return next;
}

function unwrap(el: Element): void {
    el.replaceWith(...Array.from(el.childNodes));
}

/** Formatting carried by a pasted element's style (Google Docs, Word and web pages put it there) */
function styleWraps(el: HTMLElement): string[] {
    const s = el.style;
    const wraps: string[] = [];
    const weight = s.fontWeight;
    if (weight === "bold" || weight === "bolder" || Number(weight) >= 600) wraps.push("B");
    if (s.fontStyle === "italic" || s.fontStyle === "oblique") wraps.push("I");
    const decoration = `${s.textDecorationLine} ${s.textDecoration}`;
    if (decoration.includes("underline")) wraps.push("U");
    if (decoration.includes("line-through")) wraps.push("S");
    return wraps;
}

function wrapContent(el: Element, tags: string[]): void {
    for (const tag of tags) {
        const wrapper = el.ownerDocument.createElement(tag);
        while (el.firstChild) wrapper.appendChild(el.firstChild);
        el.appendChild(wrapper);
    }
}

/** Opened for editing: everything safe stays, so saving never strips what someone else's editor wrote */
function keepNode(el: HTMLElement): void {
    const tag = el.tagName;
    if (KEEP.has(tag)) keepAttributes(el);
    else if (tag === "TD" || tag === "TH") {
        el.append(el.ownerDocument.createTextNode(" "));
        unwrap(el);
    } else if (BLOCKS.has(tag)) keepAttributes(rename(el, "div"));
    else unwrap(el);
}

/** Pasted: only what the editor's own buttons make, so a paste from Word or a web page doesn't bring its look along */
function pasteNode(el: HTMLElement): void {
    const tag = el.tagName;
    const normalWeight = /^(normal|400|lighter)$/.test(el.style.fontWeight);
    switch (tag) {
        case "BR":
        case "UL":
        case "OL":
        case "LI":
        case "U":
        case "BLOCKQUOTE":
            keepOnlyHref(el);
            return;
        case "B":
        case "STRONG":
            if (normalWeight) unwrap(el);
            else keepOnlyHref(rename(el, "b"));
            return;
        case "I":
        case "EM":
            keepOnlyHref(rename(el, "i"));
            return;
        case "S":
        case "STRIKE":
        case "DEL":
            keepOnlyHref(rename(el, "s"));
            return;
        case "A":
            if (safeHref(el.getAttribute("href"))) keepOnlyHref(el);
            else unwrap(el);
            return;
        case "TD":
        case "TH":
            el.append(el.ownerDocument.createTextNode(" "));
            unwrap(el);
            return;
        default: {
            const block = /^(DIV|P|H[1-6]|PRE|LI)$/.test(tag) || BLOCKS.has(tag);
            const wraps = styleWraps(el);
            if (block) {
                const div = rename(el, "div");
                wrapContent(div, wraps);
            } else {
                wrapContent(el, wraps);
                unwrap(el);
            }
        }
    }
}

function keepOnlyHref(el: Element): void {
    for (const attr of Array.from(el.attributes)) {
        if (!(el.tagName === "A" && attr.name.toLowerCase() === "href")) el.removeAttribute(attr.name);
    }
}

function cleanTree(parent: Element, mode: "keep" | "paste"): void {
    for (const node of Array.from(parent.childNodes)) {
        if (node.nodeType === Node.TEXT_NODE) continue;
        if (node.nodeType !== Node.ELEMENT_NODE) {
            node.remove();
            continue;
        }
        const el = node as HTMLElement;
        if (DROP.has(el.tagName)) {
            el.remove();
            continue;
        }
        cleanTree(el, mode);
        if (mode === "paste") pasteNode(el);
        else keepNode(el);
    }
}

/**
 * Makes note HTML safe to put into the page. "keep" holds on to every safe format (a note opened for editing);
 * "paste" keeps only what the editor's buttons make (a paste or a drop).
 */
export function cleanNoteHtml(html: string, mode: "keep" | "paste" = "keep"): string {
    const doc = parse(html);
    cleanTree(doc.body, mode);
    return doc.body.innerHTML;
}

/** A note that can be changed here without losing anything: no tables, pictures or other things the editor can't make */
export function canEditNote(html: string): boolean {
    return !parse(html).body.querySelector(NOT_EDITABLE);
}

/** Lines only, with nothing that changes how the text looks */
function hasFormatting(body: HTMLElement): boolean {
    for (const el of Array.from(body.querySelectorAll("*"))) {
        if (!/^(DIV|P|BR|SPAN)$/.test(el.tagName)) return true;
        if ((el.getAttribute("style") ?? "").trim()) return true;
    }
    return false;
}

const LINE_BLOCKS = /^(DIV|P|LI|BLOCKQUOTE|UL|OL|H[1-6]|PRE|TR)$/;

/** The text of editor HTML with its lines, as a plain note stores it */
function linesOf(root: Node): string {
    const lines: string[] = [];
    let current = "";
    const walk = (node: Node) => {
        for (const child of Array.from(node.childNodes)) {
            if (child.nodeType === Node.TEXT_NODE) {
                current += child.textContent ?? "";
            } else if (child.nodeType === Node.ELEMENT_NODE) {
                const tag = (child as Element).tagName;
                if (tag === "BR") {
                    lines.push(current);
                    current = "";
                    continue;
                }
                const block = LINE_BLOCKS.test(tag);
                if (block && current) {
                    lines.push(current);
                    current = "";
                }
                walk(child);
                if (block && current) {
                    lines.push(current);
                    current = "";
                }
            }
        }
    };
    walk(root);
    if (current) lines.push(current);
    // Browsers keep runs of spaces with no-break spaces; a plain note has ordinary ones
    return lines.join("\n").split(String.fromCharCode(160)).join(" ");
}

/** Plain text as editor HTML, one line per div */
export function textToNoteHtml(text: string): string {
    if (!text) return "";
    return text
        .replace(/\r/g, "")
        .split("\n")
        .map((line) => `<div>${line ? escapeHtml(line) : "<br>"}</div>`)
        .join("");
}

/** What the editor shows for a stored note */
export function noteForEditor(stored: string, isHtml: boolean): string {
    return isHtml ? cleanNoteHtml(stored) : textToNoteHtml(stored);
}

/**
 * What a note stores for the editor's content: plain text when nothing is formatted, as notes always were,
 * so search, exports and other tools see the same text. HTML only when there's formatting to keep.
 */
export function storedNote(editorHtml: string): string {
    const doc = parse(cleanNoteHtml(editorHtml));
    const body = doc.body;
    const text = linesOf(body).replace(/\s+$/, "").replace(/^\n+/, "");
    if (!text.trim() && !body.querySelector("li")) return "";
    return hasFormatting(body) ? body.innerHTML.trim() : text;
}

/** Nothing written yet; an empty list item still counts as something */
export function isEditorEmpty(root: HTMLElement): boolean {
    return !(root.textContent ?? "").trim() && !root.querySelector("li");
}
