/**
 * P11: layout data of campaign zones. One file per act (`src/data/poe2/zones/actN.json`, own content,
 * GPL) or per source (`data/community/zones/*.json`, content under its own licence).
 * Nothing in here is invented: a zone without variants shows "no data yet".
 */

export const DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const SHAPES = ["straight", "u", "l", "unknown"] as const;
export type ZoneShape = (typeof SHAPES)[number];

export const CONFIDENCE = ["high", "average", "low"] as const;
export type ZoneConfidence = (typeof CONFIDENCE)[number];

export const ZONE_SOURCES = ["own", "community"] as const;

export interface ZoneText {
  text_de: string;
  text_en: string;
}

export interface ZoneVariant {
  id: string;
  entry: Direction;
  exit: Direction;
  shape: ZoneShape;
  note_de?: string;
  note_en?: string;
}

export interface ZoneRule extends ZoneText {
  type: string;
}

export interface ZonePoi {
  type: string;
  hint_de: string;
  hint_en: string;
}

export interface ZoneData {
  /** The id from `Generating level N area "<id>"` in Client.txt, e.g. `G1_2`. */
  areaId: string;
  name: string;
  act: number;
  /** Monster level of the zone, from the log. */
  level?: number;
  gameVersion: string;
  confidence: ZoneConfidence;
  variants: ZoneVariant[];
  rules: ZoneRule[];
  tells: ZoneText[];
  pois: ZonePoi[];
  source: (typeof ZONE_SOURCES)[number];
  license: string;
  /** Community data: where it comes from. */
  sourceUrl?: string;
  author?: string;
  verified: { by: string; date: string; inGame: boolean };
}

export interface ZoneFile {
  zones: ZoneData[];
}

const isString = (value: unknown): value is string => typeof value === "string";
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Every problem of a zone file, empty when it is fine. Used by the schema test and by the loader. */
export function validateZone(value: unknown, where = "zone"): string[] {
  const problems: string[] = [];
  const fail = (message: string) => problems.push(`${where}: ${message}`);

  if (!isObject(value)) return [`${where}: not an object`];
  const zone = value;

  for (const key of ["areaId", "name", "gameVersion", "license"] as const) {
    if (!isString(zone[key]) || !zone[key]) fail(`${key} must be a non-empty string`);
  }
  if (!Number.isInteger(zone.act) || (zone.act as number) < 1) fail("act must be a positive integer");
  if (zone.level !== undefined && !Number.isInteger(zone.level)) fail("level must be an integer");
  if (!CONFIDENCE.includes(zone.confidence as ZoneConfidence)) fail("confidence must be high, average or low");
  if (!ZONE_SOURCES.includes(zone.source as (typeof ZONE_SOURCES)[number])) fail("source must be own or community");

  if (zone.source === "community") {
    if (!isString(zone.sourceUrl) || !zone.sourceUrl) fail("community data needs sourceUrl");
    if (!isString(zone.author) || !zone.author) fail("community data needs author");
    if (zone.license === "GPL-3.0-only") fail("community data must not claim the code licence");
  }
  if (zone.source === "own" && zone.license !== "GPL-3.0-only") fail("own data is GPL-3.0-only");

  const verified = zone.verified;
  if (!isObject(verified) || !isString(verified.by) || !isString(verified.date) || typeof verified.inGame !== "boolean") {
    fail("verified needs by, date and inGame");
  }

  if (!Array.isArray(zone.variants)) fail("variants must be an array");
  else {
    const ids = new Set<string>();
    zone.variants.forEach((variant, index) => {
      const label = `variants[${index}]`;
      if (!isObject(variant)) return fail(`${label} is not an object`);
      if (!isString(variant.id) || !variant.id) fail(`${label}.id missing`);
      else if (ids.has(variant.id)) fail(`${label}.id "${variant.id}" is used twice`);
      else ids.add(variant.id);
      if (!DIRECTIONS.includes(variant.entry as Direction)) fail(`${label}.entry is not a direction`);
      if (!DIRECTIONS.includes(variant.exit as Direction)) fail(`${label}.exit is not a direction`);
      if (variant.entry === variant.exit) fail(`${label} has the same entry and exit`);
      if (!SHAPES.includes(variant.shape as ZoneShape)) fail(`${label}.shape is not valid`);
    });
  }

  const texts = (key: "rules" | "tells", fields: string[]) => {
    const list = zone[key];
    if (!Array.isArray(list)) return fail(`${key} must be an array`);
    list.forEach((entry, index) => {
      if (!isObject(entry) || fields.some((field) => !isString(entry[field]) || !entry[field])) {
        fail(`${key}[${index}] needs ${fields.join(" and ")}`);
      }
    });
  };
  texts("rules", ["type", "text_de", "text_en"]);
  texts("tells", ["text_de", "text_en"]);

  if (!Array.isArray(zone.pois)) fail("pois must be an array");
  else {
    zone.pois.forEach((poi, index) => {
      if (!isObject(poi) || !isString(poi.type) || !isString(poi.hint_de) || !isString(poi.hint_en) || !poi.type) {
        fail(`pois[${index}] needs type, hint_de and hint_en`);
      }
    });
  }

  return problems;
}

/** Problems of a whole file, including an areaId used twice inside it. */
export function validateZoneFile(value: unknown, where = "file"): string[] {
  if (!isObject(value) || !Array.isArray(value.zones)) return [`${where}: needs a "zones" array`];
  const problems: string[] = [];
  const seen = new Set<string>();
  value.zones.forEach((zone, index) => {
    problems.push(...validateZone(zone, `${where} zones[${index}]`));
    const id = isObject(zone) ? zone.areaId : undefined;
    if (isString(id)) {
      if (seen.has(id)) problems.push(`${where}: areaId "${id}" is used twice`);
      seen.add(id);
    }
  });
  return problems;
}
