import type { PobTreeSpec } from "@/domain/models";
import type { Direction, ZoneData } from "@/domain/zones";
import { ZONES } from "@/data/poe2/zones";

/** Town and hideout ids (`G1_town`, `HideoutFelled`): no card there. */
export function isSafeArea(areaId: string) {
  return /(^|_)town$|hideout/i.test(areaId);
}

export function findZone(areaId: string | undefined, zones: Map<string, ZoneData> = ZONES): ZoneData | undefined {
  return areaId ? zones.get(areaId) : undefined;
}

/** Act of an id like `G2_4_1`, also for zones that have no data file. */
export function actOfArea(areaId: string): number | undefined {
  const match = /^G(\d+)_/.exec(areaId);
  return match ? Number(match[1]) : undefined;
}

/**
 * The guide page of an act, opened in the external browser (a link only, nothing of it is embedded).
 * Only act 1 is known to exist at this address; other acts get no button rather than a guessed link.
 */
export function layoutGuideUrl(act: number | undefined): string | undefined {
  return act === 1 ? "https://mobalytics.gg/poe-2/guides/campaign-layout-act-1" : undefined;
}

/** True when the zone has anything to say about its layout. */
export function hasLayoutData(zone: ZoneData | undefined) {
  return !!zone && (zone.variants.length > 0 || zone.rules.length > 0 || zone.tells.length > 0 || zone.pois.length > 0);
}

export interface PlannedLoadout {
  specId: string;
  title: string;
  /** The level the loadout is meant for (from its title, "Level 45"). */
  level: number;
}

/**
 * Which loadout of the build fits a zone of the given level: the one with the highest level hint that
 * is not above the zone level, else the lowest one. Undefined when no loadout names a level.
 */
export function plannedLoadoutFor(specs: PobTreeSpec[] | undefined, zoneLevel: number | undefined): PlannedLoadout | undefined {
  if (zoneLevel === undefined || !specs) return undefined;
  const hinted = specs
    .filter((spec): spec is PobTreeSpec & { levelHint: number } => typeof spec.levelHint === "number")
    .sort((a, b) => a.levelHint - b.levelHint);
  if (!hinted.length) return undefined;
  const fitting = hinted.filter((spec) => spec.levelHint <= zoneLevel);
  const spec = fitting.length ? fitting[fitting.length - 1] : hinted[0];
  return { specId: spec.id, title: spec.title, level: spec.levelHint };
}

/** Unit vector of a direction on screen (N is up). */
export const DIRECTION_VECTOR: Record<Direction, [number, number]> = {
  N: [0, -1],
  NE: [0.7071, -0.7071],
  E: [1, 0],
  SE: [0.7071, 0.7071],
  S: [0, 1],
  SW: [-0.7071, 0.7071],
  W: [-1, 0],
  NW: [-0.7071, -0.7071],
};

export function oppositeDirection(direction: Direction): Direction {
  const order: Direction[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return order[(order.indexOf(direction) + 4) % 8];
}
