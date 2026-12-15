import { useEffect, useMemo, useRef, useState } from "react";
import type { PobData } from "@/domain/models";
import { sanitizePobInlineText } from "@/services/pob-display";
import { describePassives } from "@/services/pob2-view";
import { getActivePobTreeSpec } from "@/services/pob-selectors";
import { useI18n } from "@/i18n";

/** Typed levels are committed on Enter or blur: every new level can switch the loadout. */
export function LevelStepper({ level, onChange }: { level: number; onChange: (level: number) => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    const next = Number(draft);
    if (draft !== null && next > 0) onChange(next);
    setDraft(null);
  };

  return (
    <div className="eb-level" role="group" aria-label={t("level.label")}>
      <span className="eb-level-label">{t("level.label")}</span>
      <button type="button" aria-label={t("level.down")} disabled={level <= 1} onClick={() => onChange(level - 1)}>
        −
      </button>
      <input
        aria-label={t("level.label")}
        inputMode="numeric"
        maxLength={3}
        value={draft ?? String(level)}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ""))}
        onFocus={(event) => event.target.select()}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
      <button type="button" aria-label={t("level.up")} disabled={level >= 100} onClick={() => onChange(level + 1)}>
        +
      </button>
    </div>
  );
}

interface LoadoutProps {
  pob: PobData;
  onSelect: (specId: string) => void;
}

/** The route from the app icon: one ring per loadout, filled up to the active one. */
export function LoadoutTrack({ pob, onSelect }: LoadoutProps) {
  const { t } = useI18n();
  const activeRef = useRef<HTMLButtonElement>(null);
  const activeIndex = pob.treeSpecs.indexOf(getActivePobTreeSpec(pob)!);
  const points = useMemo(() => pob.treeSpecs.map((spec) => describePassives(spec).points), [pob.treeSpecs]);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeIndex]);

  if (pob.treeSpecs.length < 2) return null;

  return (
    <nav className="eb-track" aria-label={t("loadout.label")}>
      <ol>
        {pob.treeSpecs.map((spec, index) => (
          <li
            key={spec.id}
            className={index === activeIndex ? "is-active" : index < activeIndex ? "is-past" : undefined}
          >
            <button
              type="button"
              ref={index === activeIndex ? activeRef : undefined}
              aria-current={index === activeIndex ? "step" : undefined}
              onClick={() => onSelect(spec.id)}
            >
              <span className="eb-track-ring" />
              {/* The line below says the level already. */}
              <span className="eb-track-title">{sanitizePobInlineText(spec.title).replace(/^Level \d+ · /, "")}</span>
              <span className="eb-track-points">
                {spec.levelHint
                  ? t("loadout.fromLevel", { level: spec.levelHint })
                  : t("loadout.points", { count: points[index] })}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Compact loadout picker for the overlay. */
export function LoadoutSwitch({ pob, onSelect }: LoadoutProps) {
  const { t } = useI18n();
  const specs = pob.treeSpecs;
  const index = specs.indexOf(getActivePobTreeSpec(pob)!);

  if (specs.length < 2) return null;

  return (
    <div className="eb-switch">
      <button
        type="button"
        aria-label={t("loadout.previous")}
        disabled={index <= 0}
        onClick={() => onSelect(specs[index - 1].id)}
      >
        ‹
      </button>
      <select aria-label={t("loadout.label")} value={specs[index].id} onChange={(event) => onSelect(event.target.value)}>
        {specs.map((spec) => (
          <option key={spec.id} value={spec.id}>
            {sanitizePobInlineText(spec.title)}
          </option>
        ))}
      </select>
      <span className="eb-switch-count">
        {index + 1}/{specs.length}
      </span>
      <button
        type="button"
        aria-label={t("loadout.next")}
        disabled={index >= specs.length - 1}
        onClick={() => onSelect(specs[index + 1].id)}
      >
        ›
      </button>
    </div>
  );
}
