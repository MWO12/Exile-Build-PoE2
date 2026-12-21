import { useEffect, useId, useMemo, useState } from "react";
import type { Build, ItemCheckPosition, StatPriority, StatPriorityLevel, UserProgress } from "@/domain/models";
import { slotLabelWithSwap } from "@/components/poe2/GearView";
import { ALL_LOADOUTS, COMMON_STATS, ITEM_CHECK_SLOTS, pobSuggestions, priorityScopeOf } from "@/services/item-check";
import { normalizeStat } from "@/services/item-text";
import { sanitizePobInlineText, sanitizePobNotes } from "@/services/pob-display";
import { getActivePobItemSet, getActivePobTreeSpec } from "@/services/pob-selectors";
import { useAppStore } from "@/store/app-store";
import { useI18n } from "@/i18n";
import type { TranslationKey } from "@/i18n/locales/en";

const LEVELS: Array<{ value: StatPriorityLevel; key: TranslationKey }> = [
  { value: "required", key: "itemCheck.level.required" },
  { value: "wanted", key: "itemCheck.level.wanted" },
  { value: "ignore", key: "itemCheck.level.ignore" },
];

const POSITIONS: Array<{ value: ItemCheckPosition; key: TranslationKey }> = [
  { value: "cursor", key: "itemCheck.position.cursor" },
  { value: "cursor-left", key: "itemCheck.position.cursorLeft" },
  { value: "cursor-right", key: "itemCheck.position.cursorRight" },
  { value: "top-left", key: "itemCheck.position.topLeft" },
  { value: "top-right", key: "itemCheck.position.topRight" },
  { value: "bottom-left", key: "itemCheck.position.bottomLeft" },
  { value: "bottom-right", key: "itemCheck.position.bottomRight" },
];

/** First slot the loadout has an item in, else body armour. */
function firstUsedSlot(build: Build) {
  const pob = build.pob;
  const itemSet = getActivePobItemSet(pob);
  const used = new Set(pob?.items.filter((item) => item.setId === itemSet?.id).map((item) => item.slot));
  return ITEM_CHECK_SLOTS.find((slot) => used.has(slot)) ?? "Body Armour";
}

function ItemCheckSettingsForm() {
  const { state, actions } = useAppStore();
  const { t } = useI18n();
  const settings = state.itemCheck;
  const [againKey, setAgainKey] = useState("");

  useEffect(() => {
    void window.desktop?.getHotkeys().then((hotkeys) => {
      setAgainKey((hotkeys.config["item-check-again"] ?? "").replace(/CommandOrControl/g, "Ctrl").replace(/\+/g, " + "));
    });
  }, []);

  return (
    <details className="eb-ic-settings">
      <summary>{t("itemCheck.settings")}</summary>
      <label className="eb-next-toggle">
        <input
          checked={settings.watch}
          onChange={(event) => actions.setItemCheckSettings({ watch: event.target.checked })}
          type="checkbox"
        />
        <span>{t("itemCheck.watch")}</span>
      </label>
      <p className="eb-meta">{t("itemCheck.watchHint")}</p>
      <label className="eb-next-toggle">
        <input
          checked={settings.blink}
          onChange={(event) => actions.setItemCheckSettings({ blink: event.target.checked })}
          type="checkbox"
        />
        <span>{t("itemCheck.blink")}</span>
      </label>
      <label className="eb-next-toggle">
        <input
          checked={settings.closeOnMouseMove}
          onChange={(event) => actions.setItemCheckSettings({ closeOnMouseMove: event.target.checked })}
          type="checkbox"
        />
        <span>{t("itemCheck.closeOnMouseMove")}</span>
      </label>
      <label className="eb-next-count">
        <span>{t("itemCheck.position")}</span>
        <select
          onChange={(event) => actions.setItemCheckSettings({ position: event.target.value as ItemCheckPosition })}
          value={settings.position}
        >
          {POSITIONS.map((position) => (
            <option key={position.value} value={position.value}>
              {t(position.key)}
            </option>
          ))}
        </select>
      </label>
      <label className="eb-next-count">
        <span>{t("itemCheck.seconds")}</span>
        <input
          max={60}
          min={3}
          onChange={(event) => actions.setItemCheckSettings({ seconds: Number(event.target.value) })}
          type="number"
          value={settings.seconds}
        />
      </label>
      {againKey && <p className="eb-meta">{t("itemCheck.again", { key: againKey })}</p>}
    </details>
  );
}

/**
 * P9, gear tab: the stats the player wants per slot (required, wanted, ignore, with a minimum), for
 * this loadout or all of them, next to the PoB2 item's mods as suggestions. The settings of the
 * item check sit at the bottom.
 */
export function ItemCheckPanel({ build, progress }: { build: Build; progress: UserProgress }) {
  const { actions } = useAppStore();
  const { t } = useI18n();
  const listId = useId();
  const [slot, setSlot] = useState<string>(() => firstUsedSlot(build));
  const loadoutId = priorityScopeOf(build);
  const loadoutTitle = getActivePobTreeSpec(build.pob)?.title;
  const [scope, setScope] = useState<string>(ALL_LOADOUTS);
  const activeScope = scope === ALL_LOADOUTS || !loadoutId ? ALL_LOADOUTS : loadoutId;
  const entries = progress.statPriorities?.[activeScope]?.[slot] ?? [];
  const suggestions = useMemo(() => pobSuggestions(build.pob, slot), [build.pob, slot]);
  const pobItem = useMemo(() => {
    const itemSet = getActivePobItemSet(build.pob);
    return build.pob?.items.find((item) => item.setId === itemSet?.id && item.slot === slot);
  }, [build.pob, slot]);
  const note = getActivePobItemSet(build.pob)?.slots.find((entry) => entry.name === slot)?.note;
  const ownKeys = new Set(
    [ALL_LOADOUTS, loadoutId ?? ""].flatMap((key) => (progress.statPriorities?.[key]?.[slot] ?? []).map((entry) => normalizeStat(entry.stat))),
  );
  const statOptions = [...new Set([...suggestions.map((entry) => entry.stat), ...COMMON_STATS])];

  const save = (next: StatPriority[]) => actions.setStatPriorities(build.id, activeScope, slot, next);
  const update = (index: number, change: Partial<StatPriority>) =>
    save(entries.map((entry, at) => (at === index ? { ...entry, ...change } : entry)));

  return (
    <section className="eb-area eb-ic-panel">
      <h3>{t("itemCheck.heading")}</h3>
      <p className="eb-meta">{t("itemCheck.explain")}</p>
      {!window.desktop && <p className="eb-meta">{t("itemCheck.desktopRequired")}</p>}

      <div className="eb-ic-pick">
        <label>
          <span>{t("itemCheck.slot")}</span>
          <select onChange={(event) => setSlot(event.target.value)} value={slot}>
            {ITEM_CHECK_SLOTS.map((name) => (
              <option key={name} value={name}>
                {slotLabelWithSwap(name, t)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t("itemCheck.scope")}</span>
          <select onChange={(event) => setScope(event.target.value)} value={activeScope}>
            <option value={ALL_LOADOUTS}>{t("itemCheck.scopeAll")}</option>
            {loadoutId && (
              <option value={loadoutId}>{t("itemCheck.scopeLoadout", { title: sanitizePobInlineText(loadoutTitle ?? loadoutId) })}</option>
            )}
          </select>
        </label>
      </div>

      <datalist id={listId}>
        {statOptions.map((stat) => (
          <option key={stat} value={stat} />
        ))}
      </datalist>

      {entries.length === 0 ? (
        <p className="eb-meta">{t("itemCheck.empty")}</p>
      ) : (
        <ul className="eb-ic-entries">
          {entries.map((entry, index) => (
            <li key={index}>
              <input
                aria-label={t("itemCheck.stat")}
                className="eb-ic-stat"
                list={listId}
                onChange={(event) => update(index, { stat: event.target.value })}
                placeholder={t("itemCheck.statPlaceholder")}
                type="text"
                value={entry.stat}
              />
              <select
                aria-label={t("itemCheck.level")}
                className={`eb-ic-level is-${entry.level}`}
                onChange={(event) => update(index, { level: event.target.value as StatPriorityLevel })}
                value={entry.level}
              >
                {LEVELS.map((level) => (
                  <option key={level.value} value={level.value}>
                    {t(level.key)}
                  </option>
                ))}
              </select>
              <input
                aria-label={t("itemCheck.min")}
                className="eb-ic-minimum"
                onChange={(event) =>
                  update(index, { min: event.target.value === "" ? undefined : Number(event.target.value) })
                }
                placeholder={t("itemCheck.min")}
                step="any"
                type="number"
                value={entry.min ?? ""}
              />
              <button className="eb-link" onClick={() => save(entries.filter((_, at) => at !== index))} type="button">
                {t("itemCheck.remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="eb-log-actions">
        <button className="eb-link" onClick={() => save([...entries, { stat: "", level: "required" }])} type="button">
          {t("itemCheck.add")}
        </button>
      </div>
      <p className="eb-meta">{t("itemCheck.englishHint")}</p>

      {suggestions.length > 0 && (
        <div className="eb-ic-suggestions">
          <h4>{t("itemCheck.suggestions", { item: sanitizePobInlineText(pobItem?.title || pobItem?.baseType || slot) })}</h4>
          <ul>
            {suggestions.map((suggestion) => (
              <li className={ownKeys.has(suggestion.key) ? "is-taken" : undefined} key={suggestion.key}>
                <span className="eb-ic-text">{suggestion.stat}</span>
                <span className="eb-meta">{t("itemCheck.suggestionValue", { value: Math.round(suggestion.value * 10) / 10 })}</span>
                {!ownKeys.has(suggestion.key) &&
                  LEVELS.map((level) => (
                    <button
                      aria-label={t("itemCheck.adoptLabel", { stat: suggestion.stat, level: t(level.key) })}
                      className="eb-link"
                      key={level.value}
                      onClick={() => save([...entries, { stat: suggestion.stat, level: level.value }])}
                      type="button"
                    >
                      {t(level.key)}
                    </button>
                  ))}
              </li>
            ))}
          </ul>
          <p className="eb-meta">{t("itemCheck.suggestionsHint")}</p>
        </div>
      )}

      {note && (
        <p className="eb-note">
          <b>{t("itemCheck.note")}:</b> {sanitizePobNotes(note)}
        </p>
      )}

      <ItemCheckSettingsForm />
    </section>
  );
}
