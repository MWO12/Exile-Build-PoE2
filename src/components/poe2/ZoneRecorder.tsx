import { useMemo, useRef, useState } from "react";
import { MAP_COLUMNS, MAP_POINTS, MAP_ROWS, MAX_MAP_LABEL, type ZoneMap, type ZoneMapPoint, type ZoneMapPointType } from "@/domain/zones";
import { MapSymbol, ZoneMapView } from "@/components/poe2/ZoneMap";
import { ZONES } from "@/data/poe2/zones";
import { writeClipboardText } from "@/services/clipboard";
import { useClientLog } from "@/services/client-log";
import { MAX_NOTES_PER_ZONE, nextNoteId, variantFromMap } from "@/services/zone-map";
import { isSafeArea } from "@/services/zones";
import { useAppStore } from "@/store/app-store";
import { useI18n } from "@/i18n";

/**
 * P11: the player draws the map of a zone by clicking cells, after looking at the map in the game.
 * Nothing is read from the game or the screen.
 */

type Tool = "area" | "way" | ZoneMapPointType;
const TOOLS: Tool[] = ["area", ...MAP_POINTS, "way"];

const EMPTY: ZoneMap = { area: Array.from({ length: MAP_ROWS }, () => ".".repeat(MAP_COLUMNS)), points: [], paths: [] };

const setCell = (area: string[], column: number, row: number, isOn: boolean) =>
  area.map((line, index) => (index === row ? line.slice(0, column) + (isOn ? "#" : ".") + line.slice(column + 1) : line));

/** What a click on a cell does with the chosen tool. */
export function clickCell(map: ZoneMap, tool: Tool, column: number, row: number): ZoneMap {
  const x = column + 0.5;
  const y = row + 0.5;

  if (tool === "area") {
    const isOn = map.area[row][column] === "#";
    // Without ground there is nothing to stand on: points go with their cell.
    const points = isOn ? map.points.filter((point) => Math.floor(point.x) !== column || Math.floor(point.y) !== row) : map.points;
    return { ...map, area: setCell(map.area, column, row, !isOn), points };
  }

  const area = setCell(map.area, column, row, true);
  if (tool === "way") {
    const way = map.paths.find((path) => path.main)?.points ?? [];
    const last = way.at(-1);
    if (last && last[0] === x && last[1] === y) return map;
    return { ...map, area, paths: [{ main: true, points: [...way, [x, y]] }] };
  }

  const same = map.points.find((point) => Math.floor(point.x) === column && Math.floor(point.y) === row);
  const others = map.points.filter((point) => point !== same && !((tool === "entry" || tool === "exit") && point.type === tool));
  return { ...map, area, points: same?.type === tool ? others : [...others, { type: tool, x, y, ...(same?.label && { label: same.label }) }] };
}

/** One place is no way yet. */
const finished = (map: ZoneMap): ZoneMap => ({ ...map, paths: map.paths.filter((path) => path.points.length > 1) });

export function ZoneRecorder() {
  const { state, actions } = useAppStore();
  const { t } = useI18n();
  const { status } = useClientLog();
  const current = status?.area && !isSafeArea(status.area.id) ? status.area : undefined;
  const [picked, setPicked] = useState<string>();
  const [tool, setTool] = useState<Tool>("area");
  const [map, setMap] = useState<ZoneMap>(EMPTY);
  const [editedId, setEditedId] = useState<string>();
  const [message, setMessage] = useState<"saved" | "copied" | "copyFailed">();

  const zones = useMemo(() => {
    const names = new Map([...ZONES.values()].map((zone) => [zone.areaId, zone.name]));
    if (current && !names.has(current.id)) names.set(current.id, current.name || current.id);
    for (const id of Object.keys(state.zoneNotes)) if (!names.has(id)) names.set(id, id);
    return [...names];
  }, [current?.id, current?.name, state.zoneNotes]);

  const areaId = picked ?? current?.id ?? zones[0]?.[0] ?? "";
  const notes = state.zoneNotes[areaId] ?? [];
  const id = editedId ?? nextNoteId(notes);
  const variant = variantFromMap(id, finished(map));
  const isFull = !editedId && notes.length >= MAX_NOTES_PER_ZONE;
  const isEmpty = map === EMPTY;

  /** While the button is down with the area tool: whether cells are added or taken away. */
  const painting = useRef<"#" | "." | null>(null);
  const paint = (column: number, row: number) => {
    setMap((before) => (before.area[row][column] === painting.current ? before : clickCell(before, "area", column, row)));
    setMessage(undefined);
  };

  const change = (next: ZoneMap) => {
    setMap(next);
    setMessage(undefined);
  };
  const reset = () => {
    change(EMPTY);
    setEditedId(undefined);
  };
  const setLabel = (target: ZoneMapPoint, label: string) =>
    change({
      ...map,
      points: map.points.map((point) => {
        if (point !== target) return point;
        const { label: _old, ...rest } = point;
        return label ? { ...rest, label } : rest;
      }),
    });

  return (
    <details className="eb-zone-recorder">
      <summary>{t("zone.record.title")}</summary>
      <p className="eb-meta">{t("zone.record.intro")}</p>

      <label className="eb-next-count">
        <span>{t("zone.record.zone")}</span>
        <select
          onChange={(event) => {
            setPicked(event.target.value);
            reset();
          }}
          value={areaId}
        >
          {zones.map(([value, name]) => (
            <option key={value} value={value}>
              {value === current?.id ? t("zone.record.current", { name }) : name}
            </option>
          ))}
        </select>
      </label>

      <div aria-label={t("zone.record.tools")} className="eb-zone-tools" role="group">
        {TOOLS.map((entry) => (
          <button aria-pressed={tool === entry} className="eb-button" key={entry} onClick={() => setTool(entry)} type="button">
            {entry !== "area" && entry !== "way" && (
              <svg aria-hidden="true" viewBox="-4 -4 8 8">
                <MapSymbol at={[0, 0]} type={entry} />
              </svg>
            )}
            {entry === "area" || entry === "way" ? t(`zone.record.tool.${entry}`) : t(`zone.map.point.${entry}`)}
          </button>
        ))}
      </div>
      <p className="eb-meta">{t(tool === "area" ? "zone.record.hint.area" : tool === "way" ? "zone.record.hint.way" : "zone.record.hint.point")}</p>

      <div className="eb-zone-drawing">
        <div className="eb-zone-grid">
          {map.area.map((line, row) =>
            [...line].map((cell, column) => {
              const point = map.points.find((entry) => Math.floor(entry.x) === column && Math.floor(entry.y) === row);
              const place = t("zone.record.cell", { column: column + 1, row: row + 1 });
              return (
                <button
                  aria-label={point ? `${place}: ${t(`zone.map.point.${point.type}`)}` : place}
                  aria-pressed={cell === "#"}
                  key={`${column}-${row}`}
                  onClick={(event) => {
                    // The mouse has painted already; a click without it comes from the keyboard.
                    if (tool === "area" && event.detail > 0) return;
                    change(clickCell(map, tool, column, row));
                  }}
                  onPointerDown={(event) => {
                    if (tool !== "area" || event.button !== 0) return;
                    painting.current = cell === "#" ? "." : "#";
                    paint(column, row);
                  }}
                  onPointerEnter={(event) => {
                    if (!(event.buttons & 1)) painting.current = null;
                    else if (tool === "area" && painting.current) paint(column, row);
                  }}
                  type="button"
                >
                  {point && (
                    <svg aria-hidden="true" viewBox="-4 -4 8 8">
                      <MapSymbol at={[0, 0]} type={point.type} />
                    </svg>
                  )}
                </button>
              );
            }),
          )}
        </div>
        <ZoneMapView label={t("zone.record.preview")} map={finished(map)} />
      </div>

      {map.points.length > 0 && (
        <div className="eb-zone-names">
          {map.points.map((point, index) => (
            <label key={index}>
              <span>{t(`zone.map.point.${point.type}`)}</span>
              <input
                maxLength={MAX_MAP_LABEL}
                onChange={(event) => setLabel(point, event.target.value)}
                placeholder={t("zone.record.namePlaceholder")}
                type="text"
                value={point.label ?? ""}
              />
            </label>
          ))}
        </div>
      )}

      <div className="eb-search-form-buttons">
        <button
          className="eb-button is-primary"
          disabled={!variant || isFull}
          onClick={() => {
            if (!variant) return;
            actions.saveZoneNote(areaId, variant);
            reset();
            setMessage("saved");
          }}
          type="button"
        >
          {t(editedId ? "zone.record.update" : "zone.record.save")}
        </button>
        {map.paths.length > 0 && (
          <button className="eb-button" onClick={() => change({ ...map, paths: [] })} type="button">
            {t("zone.record.clearWay")}
          </button>
        )}
        {!isEmpty && (
          <button className="eb-button" onClick={reset} type="button">
            {t(editedId ? "zone.record.cancel" : "zone.record.clear")}
          </button>
        )}
      </div>
      {!isEmpty && !variant && <p className="eb-meta">{t("zone.record.missing")}</p>}
      {isFull && <p className="eb-meta">{t("zone.record.full", { max: MAX_NOTES_PER_ZONE })}</p>}

      {notes.length > 0 && (
        <ul className="eb-zone-notes">
          {notes.map((note) => (
            <li key={note.id}>
              <ZoneMapView label={t("zone.map.own", { id: note.id })} map={note.map!} small />
              <span>{t("zone.map.own", { id: note.id })}</span>
              <button
                className="eb-link"
                onClick={() => {
                  change(note.map!);
                  setEditedId(note.id);
                }}
                type="button"
              >
                {t("zone.record.edit")}
              </button>
              <button
                className="eb-link is-danger"
                onClick={() => {
                  actions.deleteZoneNote(areaId, note.id);
                  if (editedId === note.id) reset();
                }}
                type="button"
              >
                {t("zone.record.delete")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {Object.keys(state.zoneNotes).length > 0 && (
        <button
          className="eb-button"
          onClick={async () => setMessage((await writeClipboardText(JSON.stringify(state.zoneNotes))) ? "copied" : "copyFailed")}
          title={t("zone.record.copyHint")}
          type="button"
        >
          {t("zone.record.copy")}
        </button>
      )}
      <p aria-live="polite" className="eb-meta">
        {message && t(`zone.record.${message}`)}
      </p>
    </details>
  );
}
