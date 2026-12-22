import { useEffect, useMemo, useRef, useState } from "react";
import { NumberField } from "@/components/poe2/NumberField";
import type { Build, UserProgress } from "@/domain/models";
import { slotLabelWithSwap } from "@/components/poe2/GearView";
import { writeClipboardText } from "@/services/clipboard";
import { HotkeyNote } from "@/components/poe2/HotkeyNotes";
import {
  clampSearchLength,
  generateSearchEntries,
  MAX_CUSTOM_LABEL,
  MAX_CUSTOM_LENGTH,
  MAX_CUSTOM_PER_SCOPE,
  nextEntry,
  SEARCH_LENGTH_RANGE,
  type SearchEntry,
  type SearchKind,
} from "@/services/search-texts";
import { useAppStore } from "@/store/app-store";
import { getSelectedBuild } from "@/store/selectors";
import { useI18n } from "@/i18n";
import type { TranslationKey } from "@/i18n/locales/en";

type Translate = ReturnType<typeof useI18n>["t"];

/** The list for the selected build: from its priorities and bases, general patterns and saved texts. */
export function useSearchEntries(): { build: Build | undefined; progress: UserProgress | undefined; entries: SearchEntry[] } {
  const { state } = useAppStore();
  const build = getSelectedBuild(state);
  const progress = build ? state.progressByBuildId[build.id] : undefined;
  const { maxLength, custom } = state.searchTexts;

  const entries = useMemo(
    () => generateSearchEntries({ build, progress, settings: { maxLength, custom } }),
    [build, progress, maxLength, custom],
  );

  return { build, progress, entries };
}

/**
 * Copies the next search text when its hotkey is pressed, one after the other around the list.
 * Mounted once, in the main window, which stays loaded in the tray; the overlay card only shows it.
 */
export function SearchTextsHotkey() {
  const { state, actions } = useAppStore();
  const { entries } = useSearchEntries();
  const latest = useRef({ entries, lastId: state.searchTexts.lastId });
  latest.current = { entries, lastId: state.searchTexts.lastId };

  useEffect(
    () =>
      window.desktop?.onShortcut((name) => {
        if (name !== "copy-search-text") return;
        const entry = nextEntry(latest.current.entries, latest.current.lastId);
        if (!entry) return;

        // Remember it even if the clipboard refuses, so the next press moves on.
        actions.setSearchCursor(entry.id);
        void writeClipboardText(entry.text);
      }),
    [actions],
  );

  return null;
}

const GROUPS: Array<{ id: string; kinds: SearchKind[]; title: TranslationKey }> = [
  { id: "stats", kinds: ["required", "wanted"], title: "search.group.stats" },
  { id: "base", kinds: ["base"], title: "search.group.base" },
  { id: "leveling", kinds: ["leveling"], title: "search.group.leveling" },
  { id: "custom", kinds: ["custom"], title: "search.group.custom" },
];

const LEVELING_KEYS: Record<string, TranslationKey> = {
  movementSpeed: "search.leveling.movementSpeed",
  skillLevels: "search.leveling.skillLevels",
  spirit: "search.leveling.spirit",
  allResistances: "search.leveling.allResistances",
  maxLife: "search.leveling.maxLife",
};

/** What an entry does, in a sentence. */
export function describeEntry(entry: SearchEntry, t: Translate, level?: number): string {
  const slots = (entry.slots ?? []).map((slot) => slotLabelWithSwap(slot, t)).join(", ");
  const stats = (entry.stats ?? []).join("; ");

  switch (entry.kind) {
    case "required":
      return t("search.desc.required", { slots, stats });
    case "wanted":
      return entry.required?.length
        ? t("search.desc.wantedAnd", { slots, stats, required: entry.required.join("; ") })
        : t("search.desc.wanted", { slots, stats });
    case "base":
      return t("search.desc.base", { type: entry.baseType ?? "", slots, level: level ?? 1 });
    case "leveling":
      return LEVELING_KEYS[entry.pattern ?? ""] ? t(LEVELING_KEYS[entry.pattern ?? ""]) : (entry.pattern ?? "");
    case "custom": {
      const label = entry.label || t("search.desc.unnamed");
      return t(entry.scope === "global" ? "search.desc.customGlobal" : "search.desc.customBuild", { label });
    }
  }
}

interface ListProps {
  entries: SearchEntry[];
  lastId?: string;
  maxLength: number;
  level?: number;
  /** Panel only: edit and delete of saved texts. */
  onEdit?: (entry: SearchEntry) => void;
  onDelete?: (entry: SearchEntry) => void;
  /** Called after a click copied the text, so the hotkey continues from there. */
  onCopied: (entry: SearchEntry) => void;
  /** Overlay: no headings and no length notes. */
  condensed?: boolean;
}

function SearchRow({ entry, lastId, nextId, maxLength, level, onEdit, onDelete, onCopied, condensed }: ListProps & { entry: SearchEntry; nextId?: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [state]);

  const copy = async () => {
    const done = await writeClipboardText(entry.text);
    setState(done ? "copied" : "failed");
    onCopied(entry);
  };
  const isLast = entry.id === lastId;

  return (
    <li className={`eb-search-row${isLast ? " is-last" : ""}${entry.id === nextId ? " is-next" : ""}`}>
      <p className="eb-search-desc">
        {describeEntry(entry, t, level)}
        {entry.part && <span className="eb-tag">{t("search.part", entry.part)}</span>}
        {entry.id === nextId && <span className="eb-tag is-next">{t("search.next")}</span>}
      </p>
      <div className="eb-next-copy">
        <code className="eb-next-text">{entry.text}</code>
        <button className={`eb-button${isLast ? " is-primary" : ""}`} onClick={() => void copy()} type="button">
          {state === "copied" ? t("search.copied") : state === "failed" ? t("search.copyFailed") : t("search.copy")}
        </button>
        {onEdit && entry.kind === "custom" && (
          <button className="eb-button" onClick={() => onEdit(entry)} type="button">
            {t("search.custom.edit")}
          </button>
        )}
        {onDelete && entry.kind === "custom" && (
          <button className="eb-button" onClick={() => onDelete(entry)} type="button">
            {t("search.custom.delete")}
          </button>
        )}
      </div>
      {!condensed && (
        <p className="eb-meta">
          {t("search.length", { count: entry.text.length })}
          {entry.truncated && <> · {t("search.truncated")}</>}
          {entry.overLimit && <> · {t("search.overLimit", { max: maxLength })}</>}
        </p>
      )}
      <span aria-live="polite" className="eb-next-status">
        {state === "copied" ? t("search.copiedText", { text: entry.text }) : ""}
      </span>
    </li>
  );
}

/** The texts, in the order of the hotkey, grouped by where they come from. */
export function SearchTextList(props: ListProps) {
  const { t } = useI18n();
  const next = nextEntry(props.entries, props.lastId);

  if (props.condensed) {
    return (
      <ul className="eb-search-list">
        {props.entries.map((entry) => (
          <SearchRow key={entry.id} {...props} entry={entry} nextId={next?.id} />
        ))}
      </ul>
    );
  }

  return (
    <>
      {GROUPS.map(({ id, kinds, title }) => {
        const entries = props.entries.filter((entry) => kinds.includes(entry.kind));
        if (entries.length === 0) return null;

        return (
          <div className="eb-search-group" key={id}>
            <h4>{t(title)}</h4>
            <ul className="eb-search-list">
              {entries.map((entry) => (
                <SearchRow key={entry.id} {...props} entry={entry} nextId={next?.id} />
              ))}
            </ul>
          </div>
        );
      })}
    </>
  );
}

/** The hint under the heading; says so when the OS refused the hotkey, as the Hotkeys menu does. */
export function HotkeyHint() {
  return (
    <HotkeyNote action="copy-search-text" bound="search.hotkey" refused="search.hotkeyFailed" unset="search.hotkeyUnset" />
  );
}

function CustomForm({
  build,
  editing,
  onDone,
}: {
  build: Build;
  editing?: SearchEntry;
  onDone: () => void;
}) {
  const { state, actions } = useAppStore();
  const { t } = useI18n();
  const [label, setLabel] = useState(editing?.label ?? "");
  const [text, setText] = useState(editing?.text ?? "");
  const [scope, setScope] = useState<"build" | "global">(editing?.scope ?? "build");
  const [refused, setRefused] = useState(false);

  const id = editing ? editing.id.replace(/^custom:(build|global):/, "") : undefined;
  const saved = (scope === "global" ? state.searchTexts.custom : state.progressByBuildId[build.id]?.customSearches) ?? [];
  // The store drops a text over the limit without a word; one that is already there is only replaced.
  const isFull =
    saved.length >= MAX_CUSTOM_PER_SCOPE && !(editing?.scope === scope && saved.some((entry) => entry.id === id));

  const save = () => {
    if (!text.trim()) return;
    if (isFull) {
      setRefused(true);
      return;
    }

    // Moving a text to the other place means saving it there and removing it here.
    if (editing && editing.scope !== scope) actions.deleteCustomSearch(editing.scope === "global" ? "global" : build.id, id!);
    actions.saveCustomSearch(scope === "global" ? "global" : build.id, {
      ...(editing && editing.scope === scope && { id }),
      label,
      text,
    });
    setLabel("");
    setText("");
    setRefused(false);
    onDone();
  };

  return (
    <form
      className="eb-search-form"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <h4>{t("search.custom.heading")}</h4>
      <label>
        <span>{t("search.custom.label")}</span>
        <input maxLength={MAX_CUSTOM_LABEL} onChange={(event) => setLabel(event.target.value)} type="text" value={label} />
      </label>
      <label>
        <span>{t("search.custom.text")}</span>
        <input
          maxLength={MAX_CUSTOM_LENGTH}
          onChange={(event) => setText(event.target.value)}
          placeholder={'"to maximum Life" "to Spirit"'}
          type="text"
          value={text}
        />
      </label>
      <label>
        <span>{t("search.custom.scope")}</span>
        <select onChange={(event) => setScope(event.target.value as "build" | "global")} value={scope}>
          <option value="build">{t("search.custom.scopeBuild")}</option>
          <option value="global">{t("search.custom.scopeGlobal")}</option>
        </select>
      </label>
      {refused && isFull && (
        <p className="eb-error" role="alert">
          {t("search.custom.full", { max: MAX_CUSTOM_PER_SCOPE })}
        </p>
      )}
      <div className="eb-search-form-buttons">
        <button className="eb-button is-primary" disabled={!text.trim()} type="submit">
          {editing ? t("search.custom.update") : t("search.custom.save")}
        </button>
        {editing && (
          <button className="eb-button" onClick={onDone} type="button">
            {t("search.custom.cancel")}
          </button>
        )}
      </div>
    </form>
  );
}

/** Gear tab: the list with copy buttons, the length setting, and saving texts of your own. */
export function SearchTextsPanel({ build }: { build: Build; progress: UserProgress }) {
  const { state, actions } = useAppStore();
  const { t } = useI18n();
  const { entries, progress } = useSearchEntries();
  const [editing, setEditing] = useState<SearchEntry | undefined>();
  const settings = state.searchTexts;
  const hasStats = entries.some((entry) => entry.kind === "required" || entry.kind === "wanted");

  return (
    <section className="eb-area eb-search-panel">
      <h3>{t("search.title")}</h3>
      <p className="eb-meta">{t("search.intro")}</p>
      <HotkeyHint />
      {!hasStats && <p className="eb-meta">{t("search.emptyPriorities")}</p>}

      <SearchTextList
        entries={entries}
        lastId={settings.lastId}
        level={progress?.playerLevel}
        maxLength={settings.maxLength}
        onCopied={(entry) => actions.setSearchCursor(entry.id)}
        onDelete={(entry) =>
          actions.deleteCustomSearch(entry.scope === "global" ? "global" : build.id, entry.id.replace(/^custom:(build|global):/, ""))
        }
        onEdit={setEditing}
      />

      <CustomForm build={build} editing={editing} key={editing?.id ?? "new"} onDone={() => setEditing(undefined)} />

      <details className="eb-ic-settings">
        <summary>{t("search.settings")}</summary>
        <label className="eb-next-count">
          <span>{t("search.maxLength")}</span>
          <NumberField
            max={SEARCH_LENGTH_RANGE.max}
            min={SEARCH_LENGTH_RANGE.min}
            onChange={(value) => actions.setSearchLength(clampSearchLength(value))}
            value={settings.maxLength}
          />
        </label>
        <p className="eb-meta">{t("search.maxLengthHint")}</p>
      </details>
    </section>
  );
}

interface CardProps {
  onClose: () => void;
}

/** Overlay: the list in short form, shown by the hotkey; the one copied last is marked. */
export function SearchTextsCard({ onClose }: CardProps) {
  const { state, actions } = useAppStore();
  const { t } = useI18n();
  const { entries, progress } = useSearchEntries();
  const last = entries.find((entry) => entry.id === state.searchTexts.lastId);

  return (
    <section aria-label={t("search.card.title")} className="eb-next eb-search-card">
      <header className="eb-next-head">
        <h3>{t("search.card.title")}</h3>
        <button aria-label={t("search.card.close")} className="eb-next-close" onClick={onClose} title={t("search.card.close")} type="button">
          <svg aria-hidden="true" fill="none" height="14" stroke="currentColor" strokeLinecap="round" strokeWidth="2.5" viewBox="0 0 24 24" width="14">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      {last && (
        <p aria-live="polite" className="eb-meta">
          {t("search.copiedText", { text: last.text })}
        </p>
      )}
      {/* The list marks the text that is "next on hotkey"; that is no help when the hotkey does nothing. */}
      <HotkeyNote action="copy-search-text" refused="search.hotkeyFailed" />
      <SearchTextList
        condensed
        entries={entries}
        lastId={state.searchTexts.lastId}
        level={progress?.playerLevel}
        maxLength={state.searchTexts.maxLength}
        onCopied={(entry) => actions.setSearchCursor(entry.id)}
      />
    </section>
  );
}
