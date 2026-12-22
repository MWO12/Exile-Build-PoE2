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

/**
 * Files that fail the schema are skipped, so a bad file cannot break the overlay. The first entry of a
 * zone wins, but one without layout data gives way to one that has some.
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
      if (!known || (!hasLayoutData(known) && hasLayoutData(zone))) zones.set(zone.areaId, zone);
    }
  }
  return zones;
}

export const ZONES = collectZones({ ...own, ...community, ...fixtures });
