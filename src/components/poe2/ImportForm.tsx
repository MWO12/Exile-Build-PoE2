import { type DragEvent, useState } from "react";
import type { BuildSourceType } from "@/domain/models";
import { useI18n } from "@/i18n";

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

  const importText = async () => {
    const source = value.trim();
    setEmptyError(!source);
    if (source && (await onImport(detectSourceType(source), source))) setValue("");
  };

  const importFile = async (file?: File) => {
    if (!file) return;
    setEmptyError(false);
    await onImport("file", await file.text());
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setDropTarget(false);
    void importFile(event.dataTransfer.files[0]);
  };

  const message = isEmptyError ? t("import.emptyError") : error;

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
            accept=".xml,.txt"
            onChange={(event) => {
              void importFile(event.target.files?.[0]);
              event.target.value = "";
            }}
            type="file"
          />
        </label>
      </div>
    </form>
  );
}
