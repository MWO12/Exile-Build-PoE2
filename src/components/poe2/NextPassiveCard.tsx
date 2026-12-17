import { useEffect, useMemo, useState } from "react";
import { isPoe2Build } from "@/services/build-tabs";
import { writeClipboardText } from "@/services/clipboard";
import { buildPassivePlan } from "@/services/passive-plan";
import { describeNextPassive, type PassiveSearch } from "@/services/passive-search";
import { weaponSetName } from "@/services/pob2-view";
import { useAppStore } from "@/store/app-store";
import { getSelectedBuild } from "@/store/selectors";
import { useI18n } from "@/i18n";

/** The next passive of the selected build; `done` when its plan has no step left. */
export function useNextPassive() {
  const { state } = useAppStore();
  const build = getSelectedBuild(state);
  const pob = build && isPoe2Build(build) ? build.pob : undefined;
  const steps = build ? state.progressByBuildId[build.id]?.passiveSteps : undefined;

  return useMemo(() => {
    if (!pob) return { next: undefined, done: false };

    const plan = buildPassivePlan(pob);
    const next = describeNextPassive(pob, steps, { plan });
    return { next, done: !next && plan.tracks.length > 0 };
  }, [pob, steps]);
}

/**
 * Copies the search text of the next passive when its hotkey is pressed. Mounted once, in the main
 * window, which stays loaded in the tray; the cards in both windows only say that it happened.
 */
export function PassiveSearchHotkey() {
  const text = useNextPassive().next?.search?.text;

  useEffect(
    () =>
      window.desktop?.onShortcut((name) => {
        if (name === "copy-passive-search" && text) void writeClipboardText(text);
      }),
    [text],
  );

  return null;
}

function MatchNote({ search }: { search: PassiveSearch }) {
  const { t } = useI18n();

  if (search.matches <= 1) return <p className="eb-meta">{t("nextPassive.unique")}</p>;

  return (
    <p className="eb-meta">
      {t("nextPassive.matches", { count: search.matches })}{" "}
      {search.near && (
        <>
          {t("nextPassive.near")} <strong className="eb-name">{search.near.name}</strong>
        </>
      )}
    </p>
  );
}

interface NextPassiveCardProps {
  /** Overlay: hides the card again. */
  onClose?: () => void;
  /**
   * Overlay: counts the presses of the copy hotkey, which may have mounted this card. Without it
   * the card listens to the hotkey itself.
   */
  copySignal?: number;
}

/** The one passive to take next, with a text for the game's passive tree search (P8, way B). */
export function NextPassiveCard({ onClose, copySignal }: NextPassiveCardProps) {
  const { t } = useI18n();
  const { next, done } = useNextPassive();
  const [copied, setCopied] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const searchText = next?.search?.text;
  const listens = copySignal === undefined;

  // The hotkey copies in the main window (PassiveSearchHotkey); the cards only show it.
  useEffect(() => {
    if (!listens) return;
    return window.desktop?.onShortcut((name) => {
      if (name === "copy-passive-search" && searchText) setCopied(searchText);
    });
  }, [listens, searchText]);

  useEffect(() => {
    if (copySignal && searchText) setCopied(searchText);
    // Only a new press counts, not a new text.
  }, [copySignal]);

  useEffect(() => {
    if (!copied && !failed) return;
    const timer = window.setTimeout(() => {
      setCopied(null);
      setFailed(null);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [copied, failed]);

  const label = (text: string, idle: string) =>
    copied === text ? t("nextPassive.copied") : failed === text ? t("nextPassive.copyFailed") : idle;

  const copy = async (text: string) => {
    const done = await writeClipboardText(text);
    setCopied(done ? text : null);
    setFailed(done ? null : text);
  };

  if (!next) {
    return done ? (
      <section className="eb-next">
        <h3>{t("nextPassive.title")}</h3>
        <p className="eb-meta">{t("nextPassive.done")}</p>
      </section>
    ) : null;
  }

  const { step, total, name, stats, kind, target, search } = next;

  return (
    <section aria-label={t("nextPassive.title")} className={`eb-next${copied ? " is-copied" : ""}`}>
      <header className="eb-next-head">
        <h3>{t("nextPassive.title")}</h3>
        <span className="eb-meta">
          {t(step.track === "asc" ? "nextPassive.stepAscendancy" : "nextPassive.step", { step: step.step, total })}
        </span>
        {step.weaponSet > 0 && (
          <abbr className="eb-set" title={t("weaponSet.only", { set: weaponSetName(step.weaponSet) })}>
            {weaponSetName(step.weaponSet)}
          </abbr>
        )}
        {onClose && (
          <button aria-label={t("nextPassive.close")} className="eb-next-close" onClick={onClose} title={t("nextPassive.close")} type="button">
            <svg aria-hidden="true" fill="none" height="14" stroke="currentColor" strokeLinecap="round" strokeWidth="2.5" viewBox="0 0 24 24" width="14">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </header>

      <p className="eb-next-name">
        <strong className="eb-name">{name}</strong> <span className="eb-tag">{t(`nextPassive.kind.${kind}`)}</span>
      </p>
      {stats.map((line, index) => (
        <p className="eb-next-stat" key={index}>
          {line}
        </p>
      ))}

      {target &&
        (target.nodeId === step.nodeId ? (
          <p className="eb-meta">{t("nextPassive.isTarget")}</p>
        ) : (
          <p className="eb-meta">
            {t("nextPassive.pointsTo", { count: target.points })} <strong className="eb-name">{target.name}</strong>
          </p>
        ))}
      {step.basis === "guess" && <p className="eb-meta">{t("nextPassive.guess")}</p>}

      {search ? (
        <div className="eb-next-search">
          <div className="eb-next-copy">
            <code className="eb-next-text">{search.text}</code>
            <button className="eb-button is-primary" onClick={() => void copy(search.text)} type="button">
              {label(search.text, t("nextPassive.copy"))}
            </button>
          </div>
          <MatchNote search={search} />
          {search.fallback && (
            <div className="eb-next-copy is-fallback">
              <span className="eb-meta">{t("nextPassive.fallback")}</span>
              <code className="eb-next-text">{search.fallback.text}</code>
              <button className="eb-button" onClick={() => void copy(search.fallback!.text)} type="button">
                {label(search.fallback.text, t("nextPassive.copyShort"))}
              </button>
            </div>
          )}
          <p className="eb-meta">{t("nextPassive.howTo")}</p>
        </div>
      ) : (
        <p className="eb-meta">{t("nextPassive.noSearch")}</p>
      )}
      <span aria-live="polite" className="eb-next-status">
        {copied ? t("nextPassive.copiedText", { text: copied }) : ""}
      </span>
    </section>
  );
}
