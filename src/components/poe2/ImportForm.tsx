import { type DragEvent, useState } from "react";
import type { BuildSourceType } from "@/domain/models";
import { useI18n } from "@/i18n";
import { groupImportFiles } from "@/services/build-planner-import";

interface ImportFormProps {
  /** The start screen gives the form more room than the sidebar. */
  large?: boolean;
  busy: boolean;
  error: string;
  /** Resolves to whether the import worked, so a failed input stays in the field. */
  onImport: (sourceType: BuildSourceType, value: string) => Promise<boolean>;
}

/** "pobb.in/abc" counts as a link: export codes are base64 and never contain a dot. */
function detectSourceType(value: string): BuildSourceType {
  return /^https?:\/\//i.test(value) || /^[\w-]+(?:\.[\w-]+)+\//.test(value) ? "link" : "code";
}

/** One field for links and codes; files import as soon as they are picked or dropped. */
export function ImportForm({ large = false, busy, error, onImport }: ImportFormProps) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const [isDropTarget, setDropTarget] = useState(false);
  const [isEmptyError, setEmptyError] = useState(false);
  const [fileError, setFileError] = useState("");

  const importText = async () => {
    const source = value.trim();
    setEmptyError(!source);
    setFileError("");
    if (source && (await onImport(detectSourceType(source), source))) setValue("");
  };

  const importFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setEmptyError(false);
    setFileError("");

    const contents = await Promise.all(files.map((file) => file.text()));
    let sources: string[];

    try {
      sources = groupImportFiles(contents);
    } catch (caughtError) {
      setFileError(caughtError instanceof Error ? caughtError.message : t("import.genericError"));
      return;
    }

    for (const source of sources) {
      if (!(await onImport("file", source))) return;
    }
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setDropTarget(false);
    void importFiles([...event.dataTransfer.files]);
  };

  const message = isEmptyError ? t("import.emptyError") : fileError || error;

  return (
    <form
      className={`eb-import ${large ? "is-large" : ""} ${isDropTarget ? "is-drop-target" : ""}`}
      onDragLeave={() => setDropTarget(false)}
      onDragOver={(event) => {
        event.preventDefault();
        setDropTarget(true);
      }}
      onDrop={handleDrop}
      onSubmit={(event) => {
        event.preventDefault();
        void importText();
      }}
    >
      <textarea
        aria-label={t("import.sourceLabel")}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        placeholder={t("import.sourcePlaceholder")}
        rows={large ? 4 : 2}
        spellCheck={false}
        value={value}
      />
      {message && (
        <p className="eb-error" role="alert">
          {message}
        </p>
      )}
      <div className="eb-import-actions">
        <button className="eb-button is-primary" disabled={busy} type="submit">
          {busy ? t("import.importing") : t("import.importBuild")}
        </button>
        <label className="eb-button">
          {t("import.chooseFile")}
          <input
            accept=".build,.xml,.txt"
            multiple
            onChange={(event) => {
              void importFiles([...(event.target.files ?? [])]);
              event.target.value = "";
            }}
            type="file"
          />
        </label>
      </div>
      <p className="eb-meta">{t("import.fileHint")}</p>
    </form>
  );
}
