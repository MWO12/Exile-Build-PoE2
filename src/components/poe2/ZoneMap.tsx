import { useState } from "react";
import { BY_PERMISSION, type ZoneMap, type ZoneMapPointType, type ZoneVariant } from "@/domain/zones";
import { layoutMap, placeLabels, type Turn, UPRIGHT, type XY } from "@/services/zone-map";
import { useI18n } from "@/i18n";

/** P11: the drawn zone map, own design. Every kind of point has its own shape, so colour is not needed to tell them apart. */
export function MapSymbol({ type, at: [x, y], maybe }: { type: ZoneMapPointType; at: XY; maybe?: boolean }) {
  const className = `eb-map-symbol is-${type}${maybe ? " is-maybe" : ""}`;
  switch (type) {
    case "entry":
      return (
        <g className={className}>
          <circle cx={x} cy={y} r="2.6" />
          <circle className="eb-map-dot" cx={x} cy={y} r="1" />
        </g>
      );
    case "exit":
      return <rect className={className} height="5.2" rx="1" width="5.2" x={x - 2.6} y={y - 2.6} />;
    case "side":
      return <rect className={className} height="4.4" rx="1" width="4.4" x={x - 2.2} y={y - 2.2} />;
    case "boss":
      return (
        <g className={className}>
          <circle cx={x} cy={y} r="2.8" />
          <path d={`M${x - 1.2} ${y - 1.2}l2.4 2.4m0 -2.4l-2.4 2.4`} />
        </g>
      );
    case "waypoint":
      return <path className={className} d={`M${x} ${y - 2.8}l2.8 2.8l-2.8 2.8l-2.8 -2.8z`} />;
    case "checkpoint":
      return <circle className={className} cx={x} cy={y} r="1.5" />;
    case "landmark":
      return <path className={className} d={`M${x} ${y - 2.8}l2.8 4.8h-5.6z`} />;
  }
}

const EDGE = 7;

export function ZoneMapView({ map, turn = UPRIGHT, label, small }: { map: ZoneMap; turn?: Turn; label: string; small?: boolean }) {
  const { width, height, area, outline, paths, points } = layoutMap(map, turn);
  const frame = { x: -EDGE, y: -EDGE, width: width + EDGE * 2, height: height + EDGE * 2 };
  const named = small ? [] : points.filter((point) => point.label);
  const boxes = placeLabels(
    named.map((point) => ({ text: point.label!, at: point.at })),
    points.map((point) => point.at),
    paths.map((path) => path.points),
    frame,
  );
  // The main way last, so it lies on top of the side ways.
  const ordered = [...paths].sort((a, b) => Number(a.main) - Number(b.main));

  return (
    <svg
      aria-label={label}
      className={small ? "eb-map is-small" : "eb-map"}
      role="img"
      viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`}
    >
      {outline ? (
        <path className="eb-map-outline" d={outline} fillRule="evenodd" />
      ) : (
        <>
          <path className="eb-map-edge" d={area} />
          <path className="eb-map-area" d={area} />
        </>
      )}
      {ordered.map((path, index) => (
        <polyline className={path.main ? "eb-map-way is-main" : "eb-map-way"} key={index} points={path.points.map((point) => point.join(",")).join(" ")} />
      ))}
      {points.map((point, index) => (
        <MapSymbol at={point.at} key={index} maybe={point.maybe} type={point.type} />
      ))}
      {named.map((point, index) => (
        <text className="eb-map-label" key={index} textAnchor="middle" x={boxes[index].x + boxes[index].width / 2} y={boxes[index].y + boxes[index].height - 1.2}>
          {point.label}
        </text>
      ))}
    </svg>
  );
}

/** What the symbols on these maps mean; only the ones that occur. */
export function MapLegend({ map }: { map: ZoneMap }) {
  const { t } = useI18n();
  const types = [...new Set(map.points.map((point) => point.type))];
  return (
    <ul className="eb-map-legend">
      {types.map((type) => (
        <li key={type}>
          <svg aria-hidden="true" viewBox="-4 -4 8 8">
            <MapSymbol at={[0, 0]} type={type} />
          </svg>
          {t(`zone.map.point.${type}`)}
        </li>
      ))}
      {map.points.some((point) => point.maybe) && (
        <li>
          <svg aria-hidden="true" viewBox="-4 -4 8 8">
            <circle className="eb-map-symbol is-maybe" cx="0" cy="0" r="2.6" />
          </svg>
          {t("zone.map.maybe")}
        </li>
      )}
    </ul>
  );
}

/** Licence names stay as they are; a permission is said in the player's language. */
export const licenseText = (license: string, t: ReturnType<typeof useI18n>["t"]) =>
  license === BY_PERMISSION ? t("zone.source.permission") : license;

export interface ZoneMapEntry {
  variant: ZoneVariant & { map: ZoneMap };
  /** Drawn by the player. */
  isOwn: boolean;
}

/** One map in full, the others small below it to choose from. The game does not say which one it is. */
export function ZoneMaps({ entries, locale }: { entries: ZoneMapEntry[]; locale: string }) {
  const { t } = useI18n();
  const [chosen, setChosen] = useState(0);
  const [turn, setTurn] = useState<Turn>(UPRIGHT);
  const index = Math.min(chosen, entries.length - 1);
  const { variant, isOwn } = entries[index];
  const nameOf = (entry: ZoneMapEntry) => t(entry.isOwn ? "zone.map.own" : "zone.map.name", { id: entry.variant.id });
  const note = locale === "de" ? variant.note_de || variant.note_en : variant.note_en || variant.note_de;

  return (
    <div className="eb-map-block">
      <div className="eb-map-head">
        <h4>{nameOf(entries[index])}</h4>
        <button
          className="eb-link"
          onClick={() => setTurn(({ turns, mirrored }) => ({ turns: (turns + 1) % 4, mirrored }))}
          title={t("zone.map.turnHint")}
          type="button"
        >
          {t("zone.map.turn")}
        </button>
        <button
          className="eb-link"
          // Mirrors what is on screen: turning comes after mirroring, so an odd turn has to be reversed.
          onClick={() => setTurn(({ turns, mirrored }) => ({ turns: (4 - turns) % 4, mirrored: !mirrored }))}
          title={t("zone.map.turnHint")}
          type="button"
        >
          {t("zone.map.mirror")}
        </button>
      </div>
      <ZoneMapView label={nameOf(entries[index])} map={variant.map} turn={turn} />
      {entries.length > 1 && (
        <div className="eb-map-choice">
          {entries.map((entry, position) => (
            <button
              aria-pressed={position === index}
              key={`${entry.isOwn}-${entry.variant.id}`}
              onClick={() => {
                setChosen(position);
                setTurn(UPRIGHT);
              }}
              title={nameOf(entry)}
              type="button"
            >
              <ZoneMapView label={nameOf(entry)} map={entry.variant.map} small />
            </button>
          ))}
        </div>
      )}
      <MapLegend map={variant.map} />
      {note && <p>{note}</p>}
      <p className="eb-meta">
        {!isOwn && variant.sightings !== undefined && `${t(variant.sightings === 1 ? "zone.map.sightingsOne" : "zone.map.sightings", { count: variant.sightings })} `}
        {variant.credit && `${t("zone.source.community", { author: variant.credit.author, license: licenseText(variant.credit.license, t) })}. `}
        {t("zone.map.mayDiffer")}
      </p>
    </div>
  );
}
