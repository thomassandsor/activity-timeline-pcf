import * as React from "react";
import {
    Button, Input, makeStyles, Menu, MenuDivider, MenuItem, MenuList, MenuPopover, MenuTrigger, mergeClasses, Popover, PopoverSurface, PopoverTrigger, shorthands,
    ToggleButton, tokens, Tooltip,
} from "@fluentui/react-components";
import {
    ChevronDownRegular, HighlightRegular, LinkRegular, TextBoldRegular, TextBulletListLtrRegular, TextClearFormattingRegular, TextColorRegular,
    TextIndentDecreaseLtrRegular, TextIndentIncreaseLtrRegular, TextItalicRegular, TextNumberListLtrRegular, TextQuoteRegular, TextStrikethroughRegular,
    TextUnderlineRegular,
} from "@fluentui/react-icons";
import { escapeHtml, looksLikeHtml } from "../model/html";
import { cleanNoteHtml, HIGHLIGHT_COLORS, isEditorEmpty, normalizeUrl, noteForEditor, storedNote, TEXT_COLORS } from "../model/richText";
import { useTimelineEnv } from "./TimelineContext";

const POPOVER_ATTR = "data-note-editor-popover";
/** Applied as a colour, then taken away again, which leaves the text in the colour around it */
const AUTO_COLOR = "#010203";
/** An empty editor starts with one empty line, so every line is a block of its own from the first one */
const EMPTY_LINE = "<div><br></div>";

const useStyles = makeStyles({
    // A field like the others in the panel: a border at rest, a brand line under it while typing
    wrap: {
        boxSizing: "border-box",
        ...shorthands.border(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke1),
        borderBottomColor: tokens.colorNeutralStrokeAccessible,
        borderRadius: tokens.borderRadiusMedium,
        backgroundColor: tokens.colorNeutralBackground1,
        ":hover": {
            ...shorthands.borderColor(tokens.colorNeutralStroke1Hover),
            borderBottomColor: tokens.colorNeutralStrokeAccessibleHover,
        },
        ":focus-within": {
            borderBottomColor: tokens.colorBrandStroke1,
            boxShadow: `inset 0 -1px 0 ${tokens.colorBrandStroke1}`,
        },
    },
    readOnly: { pointerEvents: "none" },
    toolbar: {
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        columnGap: "2px",
        rowGap: "2px",
        ...shorthands.padding("3px", "4px"),
        backgroundColor: tokens.colorNeutralBackground2,
        ...shorthands.borderBottom(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
        borderTopLeftRadius: tokens.borderRadiusMedium,
        borderTopRightRadius: tokens.borderRadiusMedium,
    },
    divider: {
        width: "1px",
        height: "16px",
        ...shorthands.margin("0", "4px"),
        backgroundColor: tokens.colorNeutralStroke2,
    },
    more: { minWidth: "auto", ...shorthands.padding("0", "6px", "0", "8px"), fontWeight: tokens.fontWeightRegular },
    area: { position: "relative" },
    editor: {
        minHeight: "64px",
        boxSizing: "border-box",
        ...shorthands.padding("6px", "8px", "8px"),
        fontFamily: tokens.fontFamilyBase,
        fontSize: tokens.fontSizeBase300,
        lineHeight: tokens.lineHeightBase300,
        color: tokens.colorNeutralForeground1,
        overflowWrap: "anywhere",
        outlineStyle: "none",
        "& p": { marginTop: 0, marginBottom: "4px" },
        "& ul": { marginTop: "2px", marginBottom: "4px", paddingLeft: "22px" },
        "& ol": { marginTop: "2px", marginBottom: "4px", paddingLeft: "22px" },
        "& blockquote": {
            ...shorthands.margin("4px", "0"),
            paddingLeft: "12px",
            ...shorthands.borderLeft("3px", "solid", tokens.colorNeutralStroke1),
            color: tokens.colorNeutralForeground2,
        },
        "& a": { color: tokens.colorBrandForegroundLink },
    },
    placeholder: {
        position: "absolute",
        top: "6px",
        left: "8px",
        right: "8px",
        color: tokens.colorNeutralForeground4,
        pointerEvents: "none",
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
    },
    notice: {
        ...shorthands.padding("0", "8px", "6px"),
        fontSize: tokens.fontSizeBase200,
        color: tokens.colorNeutralForeground3,
    },
    swatches: {
        display: "flex",
        flexDirection: "column",
        rowGap: "8px",
        ...shorthands.padding("8px"),
    },
    swatchRow: { display: "flex", columnGap: "6px" },
    swatch: {
        width: "24px",
        height: "24px",
        ...shorthands.padding(0),
        ...shorthands.border(tokens.strokeWidthThin, "solid", "rgba(0, 0, 0, 0.12)"),
        borderRadius: tokens.borderRadiusMedium,
        cursor: "pointer",
        ":hover": { boxShadow: `0 0 0 2px ${tokens.colorNeutralBackground1}, 0 0 0 3px ${tokens.colorNeutralStroke1Hover}` },
        ":focus-visible": { outlineStyle: "none", boxShadow: `0 0 0 2px ${tokens.colorNeutralBackground1}, 0 0 0 4px ${tokens.colorStrokeFocus2}` },
    },
    swatchNamed: {
        display: "flex",
        alignItems: "center",
        columnGap: "8px",
        ...shorthands.padding("2px", "4px"),
        ...shorthands.border(0),
        borderRadius: tokens.borderRadiusMedium,
        backgroundColor: "transparent",
        color: tokens.colorNeutralForeground1,
        fontFamily: tokens.fontFamilyBase,
        fontSize: tokens.fontSizeBase300,
        cursor: "pointer",
        ":hover": { backgroundColor: tokens.colorNeutralBackground1Hover },
    },
    swatchNone: {
        backgroundImage: `linear-gradient(135deg, transparent 45%, ${tokens.colorPaletteRedBorder2} 45%, ${tokens.colorPaletteRedBorder2} 55%, transparent 55%)`,
        backgroundColor: tokens.colorNeutralBackground1,
    },
    linkSurface: { display: "flex", flexDirection: "column", rowGap: "8px", width: "280px" },
    linkButtons: { display: "flex", columnGap: "8px", justifyContent: "flex-end" },
});

export interface RichTextHandle {
    /** What the note stores: plain text when nothing is formatted, else HTML */
    value(): string;
    focus(): void;
}

interface RichTextEditorProps {
    /** The stored note: plain text or HTML */
    value: string;
    label: string;
    placeholder: string;
    /** "always" in the note box; "focus" in the panel, where the text is calm until it's worked on */
    toolbar: "always" | "focus";
    readOnly?: boolean;
    /** Whether anything is written, so the note box knows when it can save */
    onEmptyChange?: (empty: boolean) => void;
    /** A pasted or dropped file. Without it, files are refused with fileHint. */
    onFile?: (file: File) => void;
    fileHint?: string;
    /** The panel: leaving the field saves, Ctrl+Enter too, Esc puts back what was there. False keeps what's typed. */
    onCommit?: (next: string) => Promise<boolean>;
}

type Active = Partial<Record<"bold" | "italic" | "underline" | "insertUnorderedList" | "insertOrderedList", boolean>>;

function isOurs(node: Node | null, wrap: HTMLElement | null): boolean {
    if (!node) return false;
    if (wrap?.contains(node)) return true;
    const el = node instanceof Element ? node : node.parentElement;
    return !!el?.closest(`[${POPOVER_ATTR}]`);
}

/**
 * The note editor: the browser's own editing with a short toolbar. Ctrl+B, Ctrl+I, Ctrl+U and Ctrl+K work as anywhere.
 * What's pasted or dropped is cleaned to the formats the toolbar makes; files go to the note's attachment.
 */
export const RichTextEditor = React.forwardRef<RichTextHandle, RichTextEditorProps>(
    ({ value, label, placeholder, toolbar, readOnly, onEmptyChange, onFile, fileHint, onCommit }, ref) => {
        const { t } = useTimelineEnv();
        const styles = useStyles();
        const wrapRef = React.useRef<HTMLDivElement>(null);
        const rootRef = React.useRef<HTMLDivElement>(null);
        const rangeRef = React.useRef<Range>();
        const dirty = React.useRef(false);
        const loaded = React.useRef<string>();
        const [focused, setFocused] = React.useState(false);
        const [empty, setEmpty] = React.useState(true);
        const [active, setActive] = React.useState<Active>({});
        const [menuOpen, setMenuOpen] = React.useState(false);
        const [linkOpen, setLinkOpen] = React.useState(false);
        const [linkUrl, setLinkUrl] = React.useState("");
        const [inLink, setInLink] = React.useState(false);
        const [notice, setNotice] = React.useState<string>();

        const updateEmpty = React.useCallback(() => {
            const root = rootRef.current;
            if (!root) return;
            const next = isEditorEmpty(root);
            setEmpty(next);
            onEmptyChange?.(next);
        }, [onEmptyChange]);

        // The note goes in when it loads or changes elsewhere; while someone is typing, what they typed wins
        React.useLayoutEffect(() => {
            const root = rootRef.current;
            if (!root || dirty.current || loaded.current === value) return;
            loaded.current = value;
            root.innerHTML = noteForEditor(value, looksLikeHtml(value)) || EMPTY_LINE;
            updateEmpty();
        }, [value, updateEmpty]);

        const read = () => storedNote(rootRef.current?.innerHTML ?? "");

        React.useImperativeHandle(ref, () => ({
            value: read,
            focus: () => rootRef.current?.focus(),
        }));

        const selectionInside = (): Range | undefined => {
            const sel = window.getSelection();
            if (!sel || sel.rangeCount === 0 || !rootRef.current?.contains(sel.anchorNode)) return undefined;
            return sel.getRangeAt(0);
        };

        const remember = () => {
            const range = selectionInside();
            if (range) rangeRef.current = range.cloneRange();
        };

        // Back into the text, with the selection it had before a menu or the link box took the focus.
        // Toolbar buttons never take it, so then the cursor is still where it is and nothing is put back.
        const restore = () => {
            const root = rootRef.current;
            if (!root) return;
            if (document.activeElement === root && selectionInside()) return;
            root.focus({ preventScroll: true });
            const range = rangeRef.current;
            if (range && root.contains(range.commonAncestorContainer)) {
                const sel = window.getSelection();
                sel?.removeAllRanges();
                sel?.addRange(range);
            }
        };

        const closestLink = (): HTMLAnchorElement | null => {
            const node = selectionInside()?.startContainer ?? rangeRef.current?.startContainer;
            const el = node instanceof Element ? node : node?.parentElement;
            const link = el?.closest("a");
            return link && rootRef.current?.contains(link) ? link : null;
        };

        const refreshActive = () => {
            if (!selectionInside()) return;
            const state = (command: string) => {
                try {
                    return document.queryCommandState(command);
                } catch {
                    return false;
                }
            };
            setActive({
                bold: state("bold"),
                italic: state("italic"),
                underline: state("underline"),
                insertUnorderedList: state("insertUnorderedList"),
                insertOrderedList: state("insertOrderedList"),
            });
            setInLink(!!closestLink());
        };

        const changed = () => {
            dirty.current = true;
            setNotice(undefined);
            updateEmpty();
            refreshActive();
        };

        /** Runs an editing command where the selection was. Colours need CSS; everything else gets plain tags. */
        const run = (command: string, arg?: string, css = false) => {
            restore();
            document.execCommand("styleWithCSS", false, css ? "true" : "false");
            document.execCommand(command, false, arg);
            if (css) document.execCommand("styleWithCSS", false, "false");
            changed();
        };

        const insertHtml = (html: string) => {
            if (!html) return;
            document.execCommand("insertHTML", false, html);
            changed();
        };

        // The toolbar shows what the text at the cursor has
        React.useEffect(() => {
            if (!focused) return;
            const onSelection = () => {
                if (selectionInside()) refreshActive();
            };
            document.addEventListener("selectionchange", onSelection);
            return () => document.removeEventListener("selectionchange", onSelection);
        });

        const commit = async () => {
            if (!onCommit || !dirty.current) return;
            const next = read();
            if (await onCommit(next)) {
                dirty.current = false;
                loaded.current = next;
            }
        };

        /** After a menu or the link box closes: if the focus went somewhere else on the page, the field was left */
        const settle = () => {
            window.setTimeout(() => {
                if (isOurs(document.activeElement, wrapRef.current)) return;
                setFocused(false);
                void commit();
            }, 0);
        };

        const takeFiles = (files: File[]) => {
            if (files.length === 0) return;
            if (onFile) onFile(files[0]);
            else if (fileHint) setNotice(fileHint);
        };

        const pastedHtml = (data: DataTransfer): string => {
            const html = data.getData("text/html");
            if (html) return cleanNoteHtml(html, "paste");
            const text = data.getData("text/plain");
            return text ? escapeHtml(text).replace(/\r?\n/g, "<br>") : "";
        };

        // --- colours, quote, links -----------------------------------------------------------------------------

        const applyTextColor = (color?: string) => {
            setMenuOpen(false);
            if (color) {
                run("foreColor", color, true);
                return;
            }
            run("foreColor", AUTO_COLOR, true);
            rootRef.current?.querySelectorAll<HTMLElement>("[style*='color']").forEach((el) => {
                if (el.style.color.replace(/\s/g, "") !== "rgb(1,2,3)") return;
                el.style.removeProperty("color");
                if (!el.getAttribute("style")?.trim() && el.tagName === "SPAN") el.replaceWith(...Array.from(el.childNodes));
            });
            changed();
        };

        const applyHighlight = (color?: string) => {
            setMenuOpen(false);
            run("hiliteColor", color ?? "transparent", true);
        };

        const toggleQuote = () => {
            restore();
            const node = selectionInside()?.startContainer;
            const el = node instanceof Element ? node : node?.parentElement;
            const quote = el?.closest("blockquote");
            const inQuote = !!quote && rootRef.current?.contains(quote) && !quote.style.marginLeft;
            run("formatBlock", inQuote ? "div" : "blockquote");
        };

        const openLink = () => {
            remember();
            const link = closestLink();
            setInLink(!!link);
            setLinkUrl(link?.getAttribute("href") ?? "");
            setLinkOpen(true);
        };

        const applyLink = () => {
            const url = normalizeUrl(linkUrl);
            if (!url) return;
            setLinkOpen(false);
            restore();
            const link = closestLink();
            const range = selectionInside();
            if (link) {
                link.setAttribute("href", url);
                changed();
            } else if (!range || range.collapsed) {
                const text = url.replace(/^mailto:/i, "");
                insertHtml(`<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>&nbsp;`);
            } else {
                run("createLink", url);
            }
        };

        const removeLink = () => {
            setLinkOpen(false);
            restore();
            const link = closestLink();
            if (link) {
                const range = document.createRange();
                range.selectNodeContents(link);
                const sel = window.getSelection();
                sel?.removeAllRanges();
                sel?.addRange(range);
            }
            run("unlink");
        };

        const showToolbar = !readOnly && (toolbar === "always" || focused || menuOpen || linkOpen);

        // Toolbar buttons keep the cursor in the text: pressing one doesn't take the focus
        const keep = (e: React.MouseEvent) => e.preventDefault();

        const toggle = (key: keyof Active, command: string, title: string, icon: React.ReactElement) => (
            <Tooltip content={title} relationship="label">
                <ToggleButton size="small" appearance="subtle" icon={icon} checked={!!active[key]} onMouseDown={keep} onClick={() => run(command)} />
            </Tooltip>
        );

        const swatch = (color: string, name: string, onPick: () => void) => (
            <Tooltip key={name} content={name} relationship="label">
                <button type="button" className={styles.swatch} style={{ backgroundColor: color }} onClick={onPick} />
            </Tooltip>
        );

        return (
            <div
                ref={wrapRef}
                className={mergeClasses(styles.wrap, readOnly && styles.readOnly)}
                onFocus={() => setFocused(true)}
                onBlur={(e) => {
                    if (isOurs(e.relatedTarget as Node | null, wrapRef.current) || menuOpen || linkOpen) return;
                    setFocused(false);
                    void commit();
                }}
            >
                {showToolbar && (
                    <div className={styles.toolbar} role="toolbar" aria-label={t("formatting")}>
                        {toggle("bold", "bold", t("formatBold"), <TextBoldRegular />)}
                        {toggle("italic", "italic", t("formatItalic"), <TextItalicRegular />)}
                        {toggle("underline", "underline", t("formatUnderline"), <TextUnderlineRegular />)}
                        <span className={styles.divider} />
                        {toggle("insertUnorderedList", "insertUnorderedList", t("formatBullets"), <TextBulletListLtrRegular />)}
                        {toggle("insertOrderedList", "insertOrderedList", t("formatNumbers"), <TextNumberListLtrRegular />)}
                        <span className={styles.divider} />
                        <Popover
                            open={linkOpen}
                            trapFocus
                            positioning="below-start"
                            onOpenChange={(_, data) => {
                                if (data.open) openLink();
                                else {
                                    setLinkOpen(false);
                                    settle();
                                }
                            }}
                        >
                            <PopoverTrigger disableButtonEnhancement>
                                <Tooltip content={t("formatLink")} relationship="label">
                                    <ToggleButton size="small" appearance="subtle" icon={<LinkRegular />} checked={inLink} onMouseDown={keep} />
                                </Tooltip>
                            </PopoverTrigger>
                            <PopoverSurface className={styles.linkSurface} {...{ [POPOVER_ATTR]: "" }}>
                                <Input
                                    autoFocus
                                    size="small"
                                    value={linkUrl}
                                    placeholder="https://"
                                    aria-label={t("linkAddress")}
                                    onChange={(_, d) => setLinkUrl(d.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                            e.preventDefault();
                                            applyLink();
                                        }
                                    }}
                                />
                                <div className={styles.linkButtons}>
                                    {inLink && (
                                        <Button size="small" appearance="secondary" onClick={removeLink}>
                                            {t("linkRemove")}
                                        </Button>
                                    )}
                                    <Button size="small" appearance="primary" disabled={!normalizeUrl(linkUrl)} onClick={applyLink}>
                                        {t("linkAdd")}
                                    </Button>
                                </div>
                            </PopoverSurface>
                        </Popover>
                        <span className={styles.divider} />
                        <Menu
                            open={menuOpen}
                            positioning="below-start"
                            onOpenChange={(_, data) => {
                                if (data.open) remember();
                                setMenuOpen(data.open);
                                if (!data.open) settle();
                            }}
                        >
                            <MenuTrigger disableButtonEnhancement>
                                <Button
                                    size="small"
                                    appearance="outline"
                                    className={styles.more}
                                    icon={<ChevronDownRegular />}
                                    iconPosition="after"
                                    aria-label={t("formatMoreLabel")}
                                    onMouseDown={keep}
                                >
                                    {t("formatMore")}
                                </Button>
                            </MenuTrigger>
                            <MenuPopover {...{ [POPOVER_ATTR]: "" }}>
                                <MenuList>
                                    <MenuItem icon={<TextStrikethroughRegular />} onClick={() => run("strikeThrough")}>
                                        {t("formatStrike")}
                                    </MenuItem>
                                    <Menu>
                                        <MenuTrigger disableButtonEnhancement>
                                            <MenuItem icon={<TextColorRegular />}>{t("formatTextColor")}</MenuItem>
                                        </MenuTrigger>
                                        <MenuPopover {...{ [POPOVER_ATTR]: "" }}>
                                            <div className={styles.swatches}>
                                                <button type="button" className={styles.swatchNamed} onClick={() => applyTextColor()}>
                                                    <span className={styles.swatch} style={{ backgroundColor: tokens.colorNeutralForeground1 }} />
                                                    {t("colorAuto")}
                                                </button>
                                                <div className={styles.swatchRow}>
                                                    {TEXT_COLORS.map((c) => swatch(c.value, t(c.key), () => applyTextColor(c.value)))}
                                                </div>
                                            </div>
                                        </MenuPopover>
                                    </Menu>
                                    <Menu>
                                        <MenuTrigger disableButtonEnhancement>
                                            <MenuItem icon={<HighlightRegular />}>{t("formatHighlight")}</MenuItem>
                                        </MenuTrigger>
                                        <MenuPopover {...{ [POPOVER_ATTR]: "" }}>
                                            <div className={styles.swatches}>
                                                <button type="button" className={styles.swatchNamed} onClick={() => applyHighlight()}>
                                                    <span className={mergeClasses(styles.swatch, styles.swatchNone)} />
                                                    {t("colorNone")}
                                                </button>
                                                <div className={styles.swatchRow}>
                                                    {HIGHLIGHT_COLORS.map((c) => swatch(c.value, t(c.key), () => applyHighlight(c.value)))}
                                                </div>
                                            </div>
                                        </MenuPopover>
                                    </Menu>
                                    <MenuDivider />
                                    <MenuItem icon={<TextIndentIncreaseLtrRegular />} onClick={() => run("indent")}>
                                        {t("formatIndent")}
                                    </MenuItem>
                                    <MenuItem icon={<TextIndentDecreaseLtrRegular />} onClick={() => run("outdent")}>
                                        {t("formatOutdent")}
                                    </MenuItem>
                                    <MenuItem icon={<TextQuoteRegular />} onClick={toggleQuote}>
                                        {t("formatQuote")}
                                    </MenuItem>
                                    <MenuDivider />
                                    <MenuItem icon={<TextClearFormattingRegular />} onClick={() => run("removeFormat")}>
                                        {t("formatClear")}
                                    </MenuItem>
                                </MenuList>
                            </MenuPopover>
                        </Menu>
                    </div>
                )}
                <div className={styles.area}>
                    <div
                        ref={rootRef}
                        className={styles.editor}
                        contentEditable={!readOnly}
                        suppressContentEditableWarning
                        role="textbox"
                        aria-multiline="true"
                        aria-label={label}
                        aria-readonly={readOnly ? true : undefined}
                        spellCheck={focused}
                        onInput={changed}
                        onKeyUp={refreshActive}
                        onMouseUp={refreshActive}
                        onKeyDown={(e) => {
                            const mod = e.ctrlKey || e.metaKey;
                            if (mod && (e.key === "k" || e.key === "K")) {
                                e.preventDefault();
                                openLink();
                            } else if (onCommit && mod && e.key === "Enter") {
                                e.preventDefault();
                                void commit();
                            } else if (onCommit && e.key === "Escape" && dirty.current) {
                                // Puts back what was there; with nothing changed, Esc closes the panel as anywhere else in it
                                e.preventDefault();
                                e.stopPropagation();
                                dirty.current = false;
                                if (rootRef.current) rootRef.current.innerHTML = noteForEditor(loaded.current ?? value, looksLikeHtml(loaded.current ?? value)) || EMPTY_LINE;
                                updateEmpty();
                            }
                        }}
                        onPaste={(e) => {
                            const files = Array.from(e.clipboardData.files);
                            e.preventDefault();
                            if (files.length > 0) takeFiles(files);
                            else insertHtml(pastedHtml(e.clipboardData));
                        }}
                        onDragOver={(e) => {
                            if (Array.from(e.dataTransfer.types).includes("Files")) e.preventDefault();
                        }}
                        onDrop={(e) => {
                            const files = Array.from(e.dataTransfer.files);
                            e.preventDefault();
                            if (files.length > 0) {
                                takeFiles(files);
                                return;
                            }
                            // Dropped text is cleaned like a paste, where it was dropped
                            const at = document.caretRangeFromPoint?.(e.clientX, e.clientY);
                            rootRef.current?.focus();
                            if (at) {
                                const sel = window.getSelection();
                                sel?.removeAllRanges();
                                sel?.addRange(at);
                            }
                            insertHtml(pastedHtml(e.dataTransfer));
                        }}
                        onClick={(e) => {
                            // A link in text that's being edited opens with Ctrl+click, as in Word and Outlook
                            const link = (e.target as Element).closest("a");
                            if (link && (e.ctrlKey || e.metaKey)) {
                                e.preventDefault();
                                window.open(link.href, "_blank", "noopener,noreferrer");
                            }
                        }}
                    />
                    {empty && (
                        <span className={styles.placeholder} aria-hidden="true">
                            {placeholder}
                        </span>
                    )}
                </div>
                {notice && <div className={styles.notice}>{notice}</div>}
            </div>
        );
    },
);
RichTextEditor.displayName = "RichTextEditor";
