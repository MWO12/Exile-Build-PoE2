import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { slotLabelWithSwap } from "@/components/poe2/GearView";
import type { ItemCheckLine, ItemCheckResult, ItemCheckStat } from "@/services/item-check";
import { useI18n } from "@/i18n";
import type { TranslationKey } from "@/i18n/locales/en";

type Translate = ReturnType<typeof useI18n>["t"];

const RESISTANCE_KEYS: Record<string, TranslationKey> = {
  fire: "itemCheck.res.fire",
  cold: "itemCheck.res.cold",
  lightning: "itemCheck.res.lightning",
  chaos: "itemCheck.res.chaos",
};

const KIND_KEYS: Partial<Record<ItemCheckLine["kind"], TranslationKey>> = {
  implicit: "itemCheck.popup.implicit",
  rune: "itemCheck.popup.rune",
  enchant: "itemCheck.popup.enchant",
};

function rarityClass(rarity = "") {
  const normalized = rarity.toLowerCase();
  return ["unique", "rare", "magic"].includes(normalized) ? `is-${normalized}` : "is-normal";
}

const formatValue = (value: number) => String(Math.round(value * 10) / 10);

function MinimumNote({ stat, t }: { stat: ItemCheckStat; t: Translate }) {
  if (stat.min === undefined || !stat.present) return null;
  return (
    <span className={`eb-ic-min ${stat.met ? "is-met" : "is-missed"}`}>
      {t(stat.met ? "itemCheck.popup.minMet" : "itemCheck.popup.minMissed", {
        value: formatValue(stat.value),
        min: formatValue(stat.min),
      })}
    </span>
  );
}

function Line({ line, result, blink, showMin, t }: { line: ItemCheckLine; result: ItemCheckResult; blink: boolean; showMin: boolean; t: Translate }) {
  const stat = line.stat !== undefined ? result.stats[line.stat] : undefined;
  const missedMin = stat && stat.min !== undefined && !stat.met;
  const kindKey = KIND_KEYS[line.kind];
  const classes = [
    "eb-ic-line",
    line.mark && `is-${line.mark}`,
    missedMin && "is-low",
    blink && line.mark === "required" && stat?.met && "is-blink",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <li className={classes}>
      {line.affix && (
        <span className="eb-ic-affix" title={line.affix}>
          {line.affix === "prefix" ? "P" : "S"}
          {line.tier}
        </span>
      )}
      {kindKey && <span className="eb-ic-kind">{t(kindKey)}</span>}
      <span className="eb-ic-text">{line.text}</span>
      {stat?.source === "pob" && <span className="eb-ic-source" title={t("itemCheck.popup.fromPob")}>PoB</span>}
      {stat && showMin && <MinimumNote stat={stat} t={t} />}
    </li>
  );
}

/** Lines of one modifier stay together, so a hybrid mod reads as one. */
function groupLines(lines: ItemCheckLine[]) {
  const groups: ItemCheckLine[][] = [];
  for (const line of lines) {
    const last = groups[groups.length - 1];
    if (last && last[0].group === line.group) last.push(line);
    else groups.push([line]);
  }
  return groups;
}

export function ItemCheckView({ result, blink }: { result: ItemCheckResult; blink: boolean }) {
  const { t } = useI18n();

  if (result.status === "foreign") {
    return (
      <div className="eb-ic">
        <p className="eb-ic-message">{t("itemCheck.popup.foreign")}</p>
      </div>
    );
  }

  const { counts, requirements = {} } = result;
  const shownMin = new Set<number>();
  const missing = result.stats.filter((stat) => stat.level === "required" && !stat.present);
  const attributes = (["str", "dex", "int"] as const)
    .filter((key) => requirements[key])
    .map((key) => `${requirements[key]} ${key[0].toUpperCase()}${key.slice(1)}`);
  const resistances = Object.entries(result.resistances ?? {})
    .filter(([, value]) => value)
    .map(([element, value]) => `${t(RESISTANCE_KEYS[element])} ${formatValue(value!)} %`);
  const flags = [
    result.corrupted && t("itemCheck.popup.corrupted"),
    result.fractured && t("itemCheck.popup.fractured"),
  ].filter(Boolean);

  return (
    <div className="eb-ic">
      <header className="eb-ic-head">
        <p className="eb-ic-slot">
          {result.slot && slotLabelWithSwap(result.slot, t)}
          {result.loadout && <span> · {t("itemCheck.popup.loadout", { title: result.loadout })}</span>}
        </p>
        <h1 className={`eb-ic-name ${rarityClass(result.rarity)}`}>{result.name ?? result.baseLine}</h1>
        {result.name && <p className="eb-ic-base">{result.baseLine}</p>}
        {result.status === "no-build" ? (
          <p className="eb-ic-message">{t("itemCheck.popup.noBuild")}</p>
        ) : counts.required + counts.wanted > 0 ? (
          <p className="eb-ic-fit">
            {counts.required > 0 && (
              <span className={counts.requiredMet === counts.required ? "is-required" : "is-missing"}>
                {t("itemCheck.popup.required", { met: counts.requiredMet, total: counts.required })}
              </span>
            )}
            {counts.wanted > 0 && (
              <span className={counts.wantedMet > 0 ? "is-wanted" : ""}>
                {t("itemCheck.popup.wanted", { met: counts.wantedMet, total: counts.wanted })}
              </span>
            )}
          </p>
        ) : (
          <p className="eb-ic-meta">{t("itemCheck.popup.noPriorities")}</p>
        )}
        {(requirements.level !== undefined || attributes.length > 0) && (
          <p className="eb-ic-meta">
            {requirements.level !== undefined && (
              <span className={result.levelOk === false ? "is-missing" : undefined}>
                {t("itemCheck.popup.level", { level: requirements.level })}
                {result.levelOk === false && ` (${t("itemCheck.popup.levelTooHigh", { level: result.playerLevel ?? "?" })})`}
              </span>
            )}
            {attributes.length > 0 && <span>{attributes.join(", ")}</span>}
          </p>
        )}
        {result.typeCheck && (
          <p className={`eb-ic-meta ${result.typeCheck.ok ? "" : "is-missing"}`}>
            {result.typeCheck.ok
              ? t("itemCheck.popup.typeMatch")
              : t("itemCheck.popup.typeMismatch", { planned: result.typeCheck.planned, item: result.typeCheck.item })}
          </p>
        )}
        {flags.length > 0 && <p className="eb-ic-meta">{flags.join(" · ")}</p>}
      </header>

      {result.unidentified ? (
        <p className="eb-ic-message">{t("itemCheck.popup.unidentified")}</p>
      ) : (
        <ul className="eb-ic-lines">
          {groupLines(result.lines).map((group, index) => (
            <li className={`eb-ic-group ${group.length > 1 ? "is-hybrid" : ""}`} key={index}>
              <ul>
                {group.map((line, lineIndex) => {
                  const showMin = line.stat !== undefined && !shownMin.has(line.stat);
                  if (line.stat !== undefined) shownMin.add(line.stat);
                  return <Line blink={blink} key={lineIndex} line={line} result={result} showMin={showMin} t={t} />;
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}

      {missing.length > 0 && (
        <ul className="eb-ic-lines eb-ic-missing">
          {missing.map((stat) => (
            <li className="eb-ic-line is-missing" key={stat.stat}>
              <span className="eb-ic-kind">{t("itemCheck.popup.missing")}</span>
              <span className="eb-ic-text">
                {stat.stat}
                {stat.min !== undefined && ` (${t("itemCheck.popup.atLeast", { min: formatValue(stat.min) })})`}
              </span>
            </li>
          ))}
        </ul>
      )}

      {resistances.length > 0 && <p className="eb-ic-meta">{t("itemCheck.popup.resistances", { list: resistances.join(" · ") })}</p>}
      {result.notes.map((note, index) => (
        <p className="eb-ic-note" key={index}>
          {note}
        </p>
      ))}
    </div>
  );
}

/** P9: the popup window. It only shows what the main window worked out. */
export function ItemCheckWindow() {
  const { t } = useI18n();
  const [shown, setShown] = useState<{ result: ItemCheckResult; blink: boolean; count: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.body.dataset.view = "item-check";
    const stop = window.desktop?.onItemCheckResult((result, blink) =>
      setShown((previous) => ({ result: result as ItemCheckResult, blink, count: (previous?.count ?? 0) + 1 })),
    );
    void window.desktop?.itemCheckReady?.();
    return stop;
  }, []);

  // Measured before paint; the main process sizes, places and shows the window from it.
  useLayoutEffect(() => {
    if (!shown || !rootRef.current) return;
    void window.desktop?.resizeItemCheck({ height: Math.ceil(rootRef.current.getBoundingClientRect().height) });
  }, [shown]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") void window.desktop?.closeItemCheck();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="eb-ic-window" ref={rootRef}>
      {shown && (
        <>
          <button
            aria-label={t("itemCheck.popup.close")}
            className="eb-ic-close"
            onClick={() => void window.desktop?.closeItemCheck()}
            type="button"
          >
            ×
          </button>
          {/* A new key restarts the blink for every new result. */}
          <ItemCheckView blink={shown.blink} key={shown.count} result={shown.result} />
          <p className="eb-ic-footer">{t("itemCheck.popup.footer")}</p>
        </>
      )}
    </div>
  );
}
