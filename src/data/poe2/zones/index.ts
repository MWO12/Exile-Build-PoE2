import type { ZoneData, ZoneFile } from "@/domain/zones";
import { hasLayoutData, validateZoneFile } from "@/domain/zones";

/**
 * Own zone data (`./*.json`) and community data (`/data/community/zones/*.json`, own licence).
 * `VITE_ZONE_FIXTURES=true` at build time adds one invented zone for checking the card in the app.
 */
const own = import.meta.glob<ZoneFile>("./*.json", { eager: true, import: "default" });
const community = import.meta.glob<ZoneFile>("/data/community/zones/*.json", { eager: true, import: "default" });
const fixtures = import.meta.env.VITE_ZONE_FIXTURES === "true"
  ? import.meta.glob<ZoneFile>("../../../services/__tests__/fixtures/zones/*.json", { eager: true, import: "default" })
  : {};

/** Both have layout data: the first one leads, the layouts of the second follow with new letters and their own credit. */
function mergeZones(first: ZoneData, second: ZoneData): ZoneData {
  const taken = first.variants.length;
  const variants = second.variants.map((variant, index) => ({
    ...variant,
    id: String.fromCharCode(65 + taken + index),
    credit: variant.credit ?? { author: second.author ?? "", license: second.license },
  }));
  return {
    ...first,
    variants: [...first.variants, ...variants],
    rules: [...first.rules, ...second.rules],
    tells: [...first.tells, ...second.tells],
    pois: [...first.pois, ...second.pois],
  };
}

/**
 * Files that fail the schema are skipped, so a bad file cannot break the overlay. An entry without layout
 * data gives way to one that has some; two with layout data are merged, in the order of the file names.
 */
export function collectZones(files: Record<string, unknown>): Map<string, ZoneData> {
  const zones = new Map<string, ZoneData>();
  for (const [name, file] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    const problems = validateZoneFile(file, name);
    if (problems.length) {
      console.warn("[Zones] Skipped an invalid zone file:", problems[0]);
      continue;
    }
    for (const zone of (file as ZoneFile).zones) {
      const known = zones.get(zone.areaId);
      if (!known || !hasLayoutData(known)) zones.set(zone.areaId, known && !hasLayoutData(zone) ? known : zone);
      else if (hasLayoutData(zone)) zones.set(zone.areaId, mergeZones(known, zone));
    }
  }
  return zones;
}

export const ZONES = collectZones({ ...own, ...community, ...fixtures });
