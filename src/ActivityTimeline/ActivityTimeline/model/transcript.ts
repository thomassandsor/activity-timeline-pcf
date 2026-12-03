import { escapeHtml, htmlToText, looksLikeHtml } from "./html";

/** One thing somebody said in a conversation (chat, voice, messaging), as Omnichannel stores it in the transcript file */
export interface TranscriptMessage {
    at: Date;
    sender: string;
    /** Said by an agent or a bot, not by the customer */
    fromAgent: boolean;
    text: string;
}

interface RawMessage {
    created?: string;
    createdDateTime?: string;
    isControlMessage?: boolean;
    isFromAgent?: boolean;
    deleted?: boolean;
    content?: unknown;
    from?: { user?: { displayName?: string }; application?: { displayName?: string } } | null;
}

/** What a message says. Bots send cards as JSON: their text when they have one, otherwise nothing a person can read. */
function messageText(content: unknown): string {
    if (typeof content !== "string") return "";
    const trimmed = content.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
            const card = JSON.parse(trimmed) as { text?: unknown };
            return typeof card?.text === "string" ? card.text.trim() : "";
        } catch {
            // Not JSON after all: a message that starts with a bracket
        }
    }
    return (looksLikeHtml(trimmed) ? htmlToText(trimmed) : trimmed).trim();
}

/**
 * Reads the transcript file of a conversation (Messages_file.txt on the msdyn_transcript record): a JSON list whose
 * entries hold the messages as a JSON string in Content. Joins and leaves, deleted messages and cards without text
 * are left out. Oldest first. Anything unreadable gives an empty list.
 */
export function parseTranscript(file: string): TranscriptMessage[] {
    let raw: RawMessage[] = [];
    try {
        const parsed = JSON.parse(file) as unknown;
        const entries = Array.isArray(parsed) ? parsed : [parsed];
        for (const entry of entries as ({ Content?: unknown } & RawMessage)[]) {
            if (typeof entry?.Content === "string") {
                const inner = JSON.parse(entry.Content) as unknown;
                if (Array.isArray(inner)) raw.push(...(inner as RawMessage[]));
            } else if (entry && typeof entry === "object" && "content" in entry) {
                raw.push(entry);
            }
        }
    } catch {
        raw = [];
    }
    const messages: TranscriptMessage[] = [];
    for (const m of raw) {
        if (!m || m.isControlMessage || m.deleted) continue;
        const text = messageText(m.content);
        const at = new Date(m.created ?? m.createdDateTime ?? "");
        if (!text || isNaN(at.getTime())) continue;
        messages.push({ at, sender: m.from?.user?.displayName ?? m.from?.application?.displayName ?? "", fromAgent: m.isFromAgent === true, text });
    }
    return messages.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * The transcript as a small HTML document body for the preview's sandboxed frame. Every text is escaped; who spoke
 * is said in words, and the agent's side is set apart by a line, never by colour alone.
 */
export function transcriptHtml(messages: TranscriptMessage[], formatWhen: (date: Date) => string): string {
    return messages
        .map((m) => {
            const side = m.fromAgent ? "border-inline-start:2px solid currentColor;padding-inline-start:10px;" : "";
            const who = m.sender ? `<strong>${escapeHtml(m.sender)}</strong> · ` : "";
            return `<div style="margin:0 0 14px;${side}"><div style="font-size:12px;opacity:0.8">${who}${escapeHtml(formatWhen(m.at))}</div>` +
                `<div style="white-space:pre-wrap">${escapeHtml(m.text)}</div></div>`;
        })
        .join("");
}

/** The summary Teams keeps on a linked chat, without its links: they point at forms and would open inside the frame */
export function chatSummaryHtml(html: string): string {
    return html.replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, "$1");
}
