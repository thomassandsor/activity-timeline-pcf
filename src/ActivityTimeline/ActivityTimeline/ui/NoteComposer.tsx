import * as React from "react";
import { Button, Input, makeStyles, mergeClasses, shorthands, Spinner, tokens, Tooltip } from "@fluentui/react-components";
import { AttachRegular, DismissRegular, DocumentRegular } from "@fluentui/react-icons";
import { NewNote } from "../data/dataSource";
import { formatSize } from "./PreviewDrawer";
import { RichTextEditor, RichTextHandle } from "./RichTextEditor";
import { useTimelineEnv } from "./TimelineContext";

const useStyles = makeStyles({
    open: {
        display: "flex",
        flexDirection: "column",
        rowGap: tokens.spacingVerticalS,
        marginBottom: tokens.spacingVerticalM,
        ...shorthands.padding(tokens.spacingVerticalM, tokens.spacingHorizontalM),
        ...shorthands.border(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke1),
        borderRadius: tokens.borderRadiusLarge,
        backgroundColor: tokens.colorNeutralBackground1,
        boxShadow: tokens.shadow4,
    },
    titleInput: {
        fontWeight: tokens.fontWeightSemibold,
    },
    footer: {
        display: "flex",
        alignItems: "center",
        columnGap: tokens.spacingHorizontalS,
    },
    spacer: { flexGrow: 1 },
    file: {
        display: "inline-flex",
        alignItems: "center",
        columnGap: tokens.spacingHorizontalXS,
        maxWidth: "60%",
        minWidth: 0,
        ...shorthands.padding("2px", "2px", "2px", tokens.spacingHorizontalXS),
        borderRadius: tokens.borderRadiusMedium,
        backgroundColor: tokens.colorNeutralBackground3,
        fontSize: tokens.fontSizeBase200,
    },
    fileName: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
    fileSize: { color: tokens.colorNeutralForeground3, whiteSpace: "nowrap" },
    thumb: {
        width: "28px",
        height: "20px",
        flexShrink: 0,
        objectFit: "cover",
        borderRadius: tokens.borderRadiusSmall,
        ...shorthands.border(tokens.strokeWidthThin, "solid", tokens.colorNeutralStroke2),
    },
    // One line; with a file attached in a narrow column it gives way first
    hint: {
        minWidth: 0,
        fontSize: tokens.fontSizeBase100,
        color: tokens.colorNeutralForeground3,
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
    },
    error: { color: tokens.colorPaletteRedForeground1, fontSize: tokens.fontSizeBase200 },
    hiddenInput: { display: "none" },
});

interface NoteComposerProps {
    onSave: (note: NewNote) => Promise<void>;
    onClose: () => void;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A pasted screenshot is called image.png by the browser; it gets a name that says what and when */
function nameScreenshot(file: File, label: string): File {
    const match = /^image\.(png|jpe?g|gif|bmp|webp)$/i.exec(file.name);
    if (!match) return file;
    const d = new Date();
    const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    return new File([file], `${label} ${stamp}.${match[1].toLowerCase()}`, { type: file.type, lastModified: file.lastModified });
}

/** Inline note editor, opened from the New menu. Closes after saving or cancelling. */
export const NoteComposer: React.FC<NoteComposerProps> = ({ onSave, onClose }) => {
    const { t, dates } = useTimelineEnv();
    const styles = useStyles();
    const [title, setTitle] = React.useState("");
    const [hasText, setHasText] = React.useState(false);
    const [file, setFile] = React.useState<File | undefined>();
    const [saving, setSaving] = React.useState(false);
    const [error, setError] = React.useState<string | undefined>();
    const fileRef = React.useRef<HTMLInputElement>(null);
    const editorRef = React.useRef<RichTextHandle>(null);

    React.useEffect(() => {
        editorRef.current?.focus();
    }, []);

    // A picture shows as a small thumbnail, so it's clear which one is attached
    const thumb = React.useMemo(() => (file?.type.startsWith("image/") ? URL.createObjectURL(file) : undefined), [file]);
    React.useEffect(() => () => (thumb ? URL.revokeObjectURL(thumb) : undefined), [thumb]);

    const reset = onClose;

    const canSave = (hasText || !!file) && !saving;

    // A note has one file. A second one doesn't replace the first without being asked.
    const attach = (next: File) => {
        if (file) {
            setError(t("noteHasFile"));
            return;
        }
        setError(undefined);
        setFile(nameScreenshot(next, t("screenshotName")));
    };

    const save = async () => {
        if (!canSave) return;
        setSaving(true);
        setError(undefined);
        try {
            await onSave({ title: title.trim() || undefined, text: editorRef.current?.value() ?? "", file });
            reset();
        } catch (e) {
            setError(`${t("noteFailed")} ${e instanceof Error ? e.message : ""}`.trim());
        } finally {
            setSaving(false);
        }
    };

    return (
        <div
            className={styles.open}
            onKeyDown={(e) => {
                // The link box and the formatting menu sit outside the note box, and their keys are theirs
                if (!e.currentTarget.contains(e.target as Node)) return;
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void save();
                }
                if (e.key === "Escape" && !hasText && !file) reset();
            }}
        >
            <Input
                className={styles.titleInput}
                appearance="underline"
                placeholder={t("noteTitle")}
                value={title}
                onChange={(_, d) => setTitle(d.value)}
            />
            <RichTextEditor
                ref={editorRef}
                value=""
                toolbar="always"
                label={t("writeNote")}
                placeholder={t("writeNote")}
                onEmptyChange={(empty) => setHasText(!empty)}
                onFile={attach}
            />
            {error && <span className={styles.error}>{error}</span>}
            <div className={styles.footer}>
                <input
                    ref={fileRef}
                    type="file"
                    className={styles.hiddenInput}
                    onChange={(e) => {
                        const picked = e.target.files?.[0];
                        if (picked) attach(picked);
                        e.target.value = "";
                    }}
                />
                {file ? (
                    <span className={styles.file}>
                        {thumb ? <img className={styles.thumb} src={thumb} alt="" /> : <DocumentRegular />}
                        <span className={styles.fileName}>{file.name}</span>
                        <span className={styles.fileSize}>{formatSize(file.size, dates.locale)}</span>
                        <Button
                            size="small"
                            appearance="transparent"
                            icon={<DismissRegular />}
                            aria-label={t("removeFile")}
                            onClick={() => {
                                setFile(undefined);
                                setError(undefined);
                            }}
                        />
                    </span>
                ) : (
                    <Tooltip content={t("attachFile")} relationship="label">
                        <Button size="small" appearance="subtle" icon={<AttachRegular />} onClick={() => fileRef.current?.click()} />
                    </Tooltip>
                )}
                <span className={mergeClasses(styles.spacer, styles.hint)}>Ctrl + Enter</span>
                <Button size="small" appearance="secondary" onClick={reset} disabled={saving}>
                    {t("cancel")}
                </Button>
                <Button size="small" appearance="primary" onClick={() => void save()} disabled={!canSave} icon={saving ? <Spinner size="extra-tiny" /> : undefined}>
                    {t("save")}
                </Button>
            </div>
        </div>
    );
};
