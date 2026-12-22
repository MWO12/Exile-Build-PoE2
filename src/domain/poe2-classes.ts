/**
 * PoE2 classes and ascendancies, generated from the Path of Building 2 passive tree
 * (`npm run data:tree2` writes `src/data/poe2/classes-poe2.json`). Nothing but the
 * legacy id table is hand-written here, so a new class or ascendancy in PoB2 only
 * needs a data refresh.
 *
 * Same export names as `poe-classes.ts` (the PoE1 module) on purpose. The PoB2
 * importer uses this module; the PoE1 module stays untouched because the challenge
 * generator still depends on it.
 *
 * Which `<Spec>` attribute to trust (checked against real exports, see HANDOFF.md):
 * `classInternalId` and `ascendancyInternalId` are stable. `classId` is an index that
 * was numbered differently up to tree 0_4 (Monk is 8 there and 10 from 0_5 on) and
 * only serves exports that predate the internal ids.
 */

import classesData from "@/data/poe2/classes-poe2.json";

export interface Poe2Ascendancy {
  /** 1-based position in the class's ascendancy list, as PoB writes `ascendClassId`. */
  index: number;
  id: string;
  name: string;
  internalId: string;
  /** Passive tree node the ascendancy starts at (absent for replacement variants). */
  startNode?: number;
  /** This ascendancy replaces the named one (e.g. Abyssal Lich replaces Lich). */
  replaces?: string;
  /** This ascendancy is replaced by the named one. */
  replacedBy?: string;
}

export interface Poe2Class {
  id: number;
  name: string;
  /** Start node on the passive tree; two classes can share one. */
  startNode: number;
  base: { str: number; dex: number; int: number };
  ascendancies: Poe2Ascendancy[];
}

export const POE2_CLASSES = (classesData as unknown as { classes: Poe2Class[] }).classes;

export const CLASS_ID_TO_NAME: Record<string, string> = Object.fromEntries(
  POE2_CLASSES.map((cls) => [String(cls.id), cls.name]),
);

export const ASCENDANCY_BY_CLASS_ID: Record<string, Record<string, string>> = Object.fromEntries(
  POE2_CLASSES.map((cls) => [
    String(cls.id),
    Object.fromEntries(cls.ascendancies.map((asc) => [String(asc.index), asc.name])),
  ]),
);

export const CLASS_IDS = Object.keys(CLASS_ID_TO_NAME);

/** Ids come from imported text: `table["__proto__"]` must be unknown, not `Object.prototype`. */
function lookup<T>(table: Record<string, T> | undefined, key: string | undefined): T | undefined {
  return table && key !== undefined && Object.hasOwn(table, key) ? table[key] : undefined;
}

export function ascendancyIdsForClass(classId: string): string[] {
  return Object.keys(lookup(ASCENDANCY_BY_CLASS_ID, classId) ?? {});
}

const ASCENDANCY_BY_INTERNAL_ID = new Map(
  POE2_CLASSES.flatMap((cls) => cls.ascendancies.map((asc) => [asc.internalId, asc.name] as const)),
);

/** `classId` → internal id for trees saved before PoB2 wrote `classInternalId` (from PoB2's PassiveSpec.lua). */
const LEGACY_CLASS_IDS: Record<string, Record<string, string>> = {
  "0_1": { "0": "2", "1": "6", "2": "9", "3": "1", "4": "7", "5": "10" },
  "0_2": { "0": "2", "1": "8", "2": "6", "3": "9", "4": "1", "5": "7", "6": "10" },
  "0_3": { "0": "2", "1": "8", "2": "6", "3": "9", "4": "1", "5": "7", "6": "10" },
};

export interface SpecClassAttributes {
  treeVersion?: string;
  classId?: string;
  classInternalId?: string;
  ascendClassId?: string;
  /** `undefined` when the attribute is absent, `""` when PoB wrote "no ascendancy". */
  ascendancyInternalId?: string;
}

/**
 * Class and ascendancy of a PoB2 tree spec. `ascendancy` is `""` when the character
 * has none yet; a field is `undefined` when the ids are unknown to the bundled data.
 */
export function resolveSpecClass(spec: SpecClassAttributes): { className?: string; ascendancy?: string } {
  const classId =
    spec.classInternalId ||
    lookup(lookup(LEGACY_CLASS_IDS, spec.treeVersion), spec.classId) ||
    spec.classId ||
    "";
  const className = lookup(CLASS_ID_TO_NAME, classId);

  if (spec.ascendancyInternalId !== undefined) {
    return {
      className,
      ascendancy: spec.ascendancyInternalId === "" ? "" : ASCENDANCY_BY_INTERNAL_ID.get(spec.ascendancyInternalId),
    };
  }

  return {
    className,
    ascendancy: spec.ascendClassId === "0" ? "" : lookup(lookup(ASCENDANCY_BY_CLASS_ID, classId), spec.ascendClassId),
  };
}
