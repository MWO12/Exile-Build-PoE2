/**
 * PoE2 classes and ascendancies, generated from the Path of Building 2 passive tree
 * (`npm run data:tree2` writes `src/data/poe2/classes-poe2.json`). Nothing is
 * hand-written here, so a new class or ascendancy in PoB2 only needs a data refresh.
 *
 * Same export names as `poe-classes.ts` (the PoE1 module) on purpose: the importer
 * switches to this module in the PoE2 importer work package. The PoE1 module stays
 * untouched because the challenge generator still depends on it.
 *
 * UNVERIFIED against real PoB2 exports: that `classId` in a PoB2 `<Spec>` equals the
 * class `id` below, and that `ascendClassId` is the 1-based `index` of the
 * ascendancy in its class (including replacement entries such as Abyssal Lich).
 * Confirm both with the PoB2 fixtures before relying on them.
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

export function ascendancyIdsForClass(classId: string): string[] {
  return Object.keys(ASCENDANCY_BY_CLASS_ID[classId] ?? {});
}
