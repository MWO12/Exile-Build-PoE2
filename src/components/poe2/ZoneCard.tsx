import { useEffect, useRef, useState } from "react";
import { NumberField } from "@/components/poe2/NumberField";
import type { PobTreeSpec } from "@/domain/models";
import { type Direction, needsCredit, type ZoneData, type ZoneShape, type ZoneVariant } from "@/domain/zones";
import { type ZoneMapEntry, ZoneMaps } from "@/components/poe2/ZoneMap";
import { ZoneRecorder } from "@/components/poe2/ZoneRecorder";
import { HotkeyNote } from "@/components/poe2/HotkeyNotes";
import { actOfArea, DIRECTION_VECTOR, findZone, hasLayoutData, isSafeArea, layoutGuideUrl, plannedLoadoutFor } from "@/services/zones";
import { useAppStore } from "@/store/app-store";
import { getSelectedBuild } from "@/store/selectors";
import { useI18n } from "@/i18n";
import type { TranslationKey } from "@/i18n/locales/en";

/* ── Pieces without state, so they can be tested alone ── */

const BOX = 56;
const HALF = BOX / 2;

/** Where a direction meets the border of the schema box (centre is 0,0). */
function edgePoint(direction: Direction): [number, number] {
  const [x, y] = DIRECTION_VECTOR[direction];
  const scale = HALF / Math.max(Math.abs(x), Math.abs(y));
  return [x * scale, y * scale];
}

/** The path from entry to exit: a line, an L through the corner, or a U that turns back. */
export function variantPath(entry: Direction, exit: Direction, shape: ZoneShape): Array<[number, number]> {
  const from = edgePoint(entry);
  const to = edgePoint(exit);
  const inward = (point: [number, number], factor: number): [number, number] => [point[0] * factor, point[1] * factor];

  // L: along one axis to the other's line, then on to the exit.
  if (shape === "l") return [from, Math.abs(from[0]) === HALF ? [to[0], from[1]] : [from[0], to[1]], to];
  if (shape === "u") return [from, inward(from, 0.35), inward(to, 0.35), to];
  return [from, to];
}

export function VariantSchema({ variant, label }: { variant: ZoneVariant; label: string }) {
  const points = variantPath(variant.entry, variant.exit, variant.shape);
  const path = points.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const [ex, ey] = points[points.length - 1];
  const [px, py] = points[points.length - 2];
  const angle = Math.atan2(ey - py, ex - px);
  const head = (side: number) => `${(ex - Math.cos(angle + side) * 7).toFixed(1)} ${(ey - Math.sin(angle + side) * 7).toFixed(1)}`;
  const [sx, sy] = points[0];

  return (
    <svg aria-label={label} className="eb-zone-schema" role="img" viewBox={`${-HALF - 6} ${-HALF - 6} ${BOX + 12} ${BOX + 12}`}>
      <title>{label}</title>
      <rect className="eb-zone-box" height={BOX} rx="3" width={BOX} x={-HALF} y={-HALF} />
      <path className="eb-zone-path" d={path} />
      <path className="eb-zone-head" d={`M${head(-0.5)} L${ex.toFixed(1)} ${ey.toFixed(1)} L${head(0.5)}`} />
      <circle className="eb-zone-entry" cx={sx} cy={sy} r="3.5" />
    </svg>
  );
}

function Compass({ label }: { label: string }) {
  const { t } = useI18n();
  return (
    <svg aria-label={label} className="eb-zone-compass" role="img" viewBox="-20 -20 40 40">
      <title>{label}</title>
      <circle className="eb-zone-box" cx="0" cy="0" r="12" />
      <path className="eb-zone-head" d="M0 -9 L0 9 M-9 0 L9 0" />
      <text className="eb-zone-letter" textAnchor="middle" x="0" y="-13.5">{t("zone.direction.N")}</text>
      <text className="eb-zone-letter" textAnchor="middle" x="15.5" y="1.5">{t("zone.direction.E")}</text>
      <text className="eb-zone-letter" textAnchor="middle" x="0" y="19">{t("zone.direction.S")}</text>
      <text className="eb-zone-letter" textAnchor="middle" x="-15.5" y="1.5">{t("zone.direction.W")}</text>
    </svg>
  );
}

/** What the card says; `area` is what the log reported, `zone` what the app knows about it. */
export interface ZoneCardViewProps {
  area?: { id: string; name?: string; level?: number };
  zone?: ZoneData;
  specs?: PobTreeSpec[];
  /** Maps the player drew of this zone; they come before the shipped ones. */
  notes?: ZoneVariant[];
  locale: string;
  onClose?: () => void;
  /** The pointer is on the card, so it should stay. */
  onHold?: (isHeld: boolean) => void;
}

const de = (locale: string) => locale === "de";

export function ZoneCardView({ area, zone, specs, notes = [], locale, onClose, onHold }: ZoneCardViewProps) {
  const { t } = useI18n();
  const pick = (german?: string, english?: string) => (de(locale) ? german || english : english || german) ?? "";
  const name = zone?.name ?? area?.name ?? area?.id;
  const level = area?.level ?? zone?.level;
  const act = zone?.act ?? (area ? actOfArea(area.id) : undefined);
  const guide = layoutGuideUrl(act);
  const plan = plannedLoadoutFor(specs, level);
  const safe = !!area && isSafeArea(area.id);
  const maps = [
    ...notes.map((variant) => ({ variant, isOwn: true })),
    ...(zone?.variants ?? []).map((variant) => ({ variant, isOwn: false })),
  ].filter((entry): entry is ZoneMapEntry => !!entry.variant.map);
  const undrawn = zone?.variants.filter((variant) => !variant.map) ?? [];
  const hasShippedData = hasLayoutData(zone);
  const hasData = hasShippedData || maps.length > 0;

  return (
    <section
      aria-label={t("zone.title")}
      className="eb-next eb-zone-card"
      onPointerEnter={() => onHold?.(true)}
      onPointerLeave={() => onHold?.(false)}
    >
      <header className="eb-next-head">
        <h3>{area ? name : t("zone.title")}</h3>
        {area && !safe && (
          <span className="eb-meta">
            {[act !== undefined && t("zone.act", { act }), level !== undefined && t("zone.level", { level })].filter(Boolean).join(" · ")}
          </span>
        )}
        {onClose && (
          <button aria-label={t("zone.close")} className="eb-next-close" onClick={onClose} title={t("zone.close")} type="button">
            <svg aria-hidden="true" fill="none" height="14" stroke="currentColor" strokeLinecap="round" strokeWidth="2.5" viewBox="0 0 24 24" width="14">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </header>

      {!area && <p className="eb-meta">{t("zone.noZone")}</p>}
      {safe && <p className="eb-meta">{t("zone.safe")}</p>}

      {area && !safe && (
        <>
          {plan ? (
            <p>{t("zone.plan", { title: plan.title.replace(/^\s*level\s*\d+\s*[·-]?\s*/i, "") || plan.title, level: plan.level })}</p>
          ) : (
            <p className="eb-meta">{t("zone.planNone")}</p>
          )}

          {!hasData && (
            <p className="eb-zone-nodata" role="status">
              <strong>{t("zone.noData")}.</strong> {zone ? t("zone.noDataKnown") : t("zone.noDataUnknown", { id: area.id })}
            </p>
          )}

          {/* The key drops the choice and the turn of the zone before. */}
          {maps.length > 0 && <ZoneMaps entries={maps} key={area.id} locale={locale} />}

          {undrawn.length > 0 && (
            <div className="eb-zone-variants">
              <div className="eb-zone-variants-head">
                <Compass label={t("zone.compass")} />
                <h4>{t("zone.variants")}</h4>
              </div>
              <ul className="eb-zone-variant-list">
                {undrawn.map((variant) => {
                  // The same letters as on the compass.
                  const entry = t(`zone.direction.${variant.entry}`);
                  const exit = t(`zone.direction.${variant.exit}`);
                  const label = t("zone.variantLabel", { id: variant.id, entry, exit });
                  const note = pick(variant.note_de, variant.note_en);
                  return (
                    <li key={variant.id}>
                      <VariantSchema label={label} variant={variant} />
                      <span>
                        <strong>{variant.id}</strong> {entry} → {exit}, {t(`zone.shape.${variant.shape}` as TranslationKey)}
                        {note && <em> {note}</em>}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="eb-meta">{t("zone.variantsNote")}</p>
            </div>
          )}

          {zone && zone.rules.length > 0 && (
            <div>
              <h4>{t("zone.rules")}</h4>
              <ul>{zone.rules.map((rule, index) => <li key={index}>{pick(rule.text_de, rule.text_en)}</li>)}</ul>
            </div>
          )}
          {zone && zone.tells.length > 0 && (
            <div>
              <h4>{t("zone.tells")}</h4>
              <ul>{zone.tells.map((tell, index) => <li key={index}>{pick(tell.text_de, tell.text_en)}</li>)}</ul>
            </div>
          )}
          {zone && zone.pois.length > 0 && (
            <div>
              <h4>{t("zone.pois")}</h4>
              <ul>
                {zone.pois.map((poi, index) => (
                  <li key={index}>
                    <strong>{poi.type === "waypoint" ? t("zone.poi.waypoint") : poi.type}</strong> {pick(poi.hint_de, poi.hint_en)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {zone && hasShippedData && (
            <p className="eb-meta">
              {t(`zone.confidence.${zone.confidence}` as TranslationKey)} ·{" "}
              {needsCredit(zone.license) && `${t("zone.source.community", { author: zone.author ?? "", license: zone.license })} · `}
              {zone.verified.inGame ? t("zone.inGame") : t("zone.notInGame")}
            </p>
          )}

          {guide && (
            <p>
              {/* A link only: the main process hands https addresses to the external browser. */}
              <a className="eb-button" href={guide} rel="noreferrer" target="_blank" title={t("zone.guideHint")}>
                {t("zone.guide")}
              </a>
            </p>
          )}
        </>
      )}
    </section>
  );
}

/* ── In the overlay: when the card comes and goes ── */

/**
 * The card follows the zone from the log: it appears after a change to a campaign zone, goes after the
 * configured time, and the hotkey shows or hides it. `visible` starts false, so opening the overlay
 * with the game already in a zone shows nothing by itself. `hasStatus` is false until the log has been
 * read; the zone is unknown before that.
 */
export function useZoneCard(areaId: string | undefined, hasStatus: boolean) {
  const { state } = useAppStore();
  const { enabled, seconds } = state.zoneCards;
  const [visible, setVisible] = useState(false);
  const previous = useRef<{ id: string | undefined } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const show = () => {
    clearTimeout(timer.current);
    setVisible(true);
    timer.current = setTimeout(() => setVisible(false), seconds * 1000);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setVisible(false);
  };
  const latest = useRef({ show, hide, visible });
  latest.current = { show, hide, visible };

  useEffect(() => {
    if (!hasStatus) return;
    // The first status is where the game already is, not a zone change.
    if (previous.current === null) {
      previous.current = { id: areaId };
      return;
    }
    if (previous.current.id === areaId) return;
    previous.current = { id: areaId };
    if (!areaId || isSafeArea(areaId)) return hide();
    if (enabled) show();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaId, hasStatus, enabled]);

  useEffect(() => () => clearTimeout(timer.current), []);

  /** Stays while the pointer is on it, then the time starts again. */
  const hold = (isHeld: boolean) => (isHeld ? clearTimeout(timer.current) : latest.current.visible && latest.current.show());

  /** The hotkey: `unseen` is true when the overlay was hidden or collapsed, so the card is shown, not toggled away. */
  const toggle = (unseen: boolean) => (unseen || !latest.current.visible ? latest.current.show() : latest.current.hide());

  return { visible, toggle, hide, hold };
}

export function ZoneCard({ area, onClose, onHold }: { area?: ClientLogStatus["area"]; onClose: () => void; onHold?: (isHeld: boolean) => void }) {
  const { state } = useAppStore();
  const { locale } = useI18n();
  const build = getSelectedBuild(state);

  return (
    <ZoneCardView
      area={area}
      locale={locale}
      notes={area && state.zoneNotes[area.id]}
      onClose={onClose}
      onHold={onHold}
      specs={build?.pob?.treeSpecs}
      zone={findZone(area?.id)}
    />
  );
}

/** Says the same as the Hotkeys menu about the hotkey of the card. */
export function ZoneHotkeyHint() {
  return <HotkeyNote action="zone-card" bound="zone.hotkey" refused="zone.hotkeyFailed" unset="zone.hotkeyUnset" />;
}

/** Settings, in the main window under the overview. */
export function ZoneCardSettingsPanel() {
  const { state, actions } = useAppStore();
  const { t } = useI18n();
  const { enabled, seconds } = state.zoneCards;

  return (
    <section className="eb-area eb-zone-settings">
      <h3>{t("zone.settings")}</h3>
      <p className="eb-meta">{t("zone.settings.intro")}</p>
      <ZoneHotkeyHint />
      <label className="eb-next-toggle">
        <input checked={enabled} onChange={(event) => actions.setZoneCardSettings({ enabled: event.target.checked })} type="checkbox" />
        <span>{t("zone.settings.enabled")}</span>
      </label>
      <label className="eb-next-count">
        <span>{t("zone.settings.seconds")}</span>
        <NumberField max={60} min={3} onChange={(value) => actions.setZoneCardSettings({ seconds: value })} value={seconds} />
      </label>
      <ZoneRecorder />
    </section>
  );
}
