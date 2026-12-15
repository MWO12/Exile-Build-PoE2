// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AppState } from "@/domain/models";
import { formatZone } from "@/services/client-log";
import { createImportedBuild } from "@/services/importer";
import { reducer } from "../app-store";

/** Level-ups from the game's log set the level of the builds linked to that character. */

// The author did not put levels into the titles; the loadout can only follow where they are.
const XML = ["1", "20", "40", "55"].reduce(
  (text, level, index) => text.replaceAll(`title="ATO ${index + 1}"`, `title="Monk level ${level}"`),
  readFileSync(
    path.join(__dirname, "..", "..", "services", "__tests__", "fixtures", "pob2", "monk-leveling-loadouts-0_4.xml"),
    "utf8",
  ),
);
const EMPTY: AppState = {
  builds: [],
  selectedBuildId: null,
  progressByBuildId: {},
  activeTab: "overview",
  overlayOpacity: 85,
};

const importMonk = async (state = EMPTY) =>
  reducer(state, { type: "import-build", build: await createImportedBuild("code", XML) });
const progressOf = (state: AppState, index = 0) => state.progressByBuildId[state.builds[index].id];
const loadoutOf = (state: AppState) => {
  const { pob } = state.builds[0];
  return pob!.treeSpecs.find((spec) => spec.id === pob!.activeTreeSpecId)!.title;
};
const link = (state: AppState, level: number, name = "Aria") =>
  reducer(state, { type: "link-character", buildId: state.builds[0].id, character: { name, level } });
const sync = (state: AppState, level: number, name = "Aria") =>
  reducer(state, { type: "sync-characters", characters: [{ name, level }] });

describe("linked character", () => {
  it("sets level and loadout at once and with every level-up", async () => {
    const linked = link(await importMonk(), 21);
    expect([progressOf(linked).playerLevel, loadoutOf(linked)]).toEqual([21, "Monk level 20"]);

    const levelled = sync(linked, 40);
    expect([progressOf(levelled).playerLevel, loadoutOf(levelled)]).toEqual([40, "Monk level 40"]);
    expect(progressOf(levelled).character).toEqual({ name: "Aria", level: 40 });
  });

  it("leaves other builds alone and ignores other characters", async () => {
    const linked = link(await importMonk(await importMonk()), 21);

    expect(sync(linked, 50, "Bram")).toBe(linked);
    expect(progressOf(sync(linked, 50), 1)).toBe(progressOf(linked, 1));
  });

  it("keeps a level set by hand until the next level-up", async () => {
    const linked = link(await importMonk(), 21);
    const ahead = reducer(linked, { type: "set-player-level", buildId: linked.builds[0].id, level: 60 });

    expect(sync(ahead, 21)).toBe(ahead);
    const levelled = sync(ahead, 22);
    expect([progressOf(levelled).playerLevel, loadoutOf(levelled)]).toEqual([22, "Monk level 20"]);
  });

  it("keeps a loadout chosen by hand until the level calls for another one", async () => {
    const linked = link(await importMonk(), 21);
    const specId = linked.builds[0].pob!.treeSpecs.find((spec) => spec.title === "INTERDULIO")!.id;
    const chosen = reducer(linked, { type: "set-pob-tree-spec", buildId: linked.builds[0].id, specId });

    expect([progressOf(sync(chosen, 22)).playerLevel, loadoutOf(sync(chosen, 22))]).toEqual([22, "INTERDULIO"]);
    expect(loadoutOf(sync(chosen, 40))).toBe("Monk level 40");
  });

  it("stops when the link is removed", async () => {
    const linked = link(await importMonk(), 21);
    const unlinked = reducer(linked, { type: "link-character", buildId: linked.builds[0].id, character: null });

    expect(progressOf(unlinked).playerLevel).toBe(21);
    expect(sync(unlinked, 30)).toBe(unlinked);
  });

  it("survives importing the build again", async () => {
    const linked = link(await importMonk(), 21);
    const build = await createImportedBuild("code", XML);
    const replaced = reducer(linked, { type: "replace-build", oldBuildId: linked.builds[0].id, build });

    expect(progressOf(replaced)).toMatchObject({ playerLevel: 21, character: { name: "Aria", level: 21 } });
    expect(loadoutOf(replaced)).toBe("Monk level 20");
  });
});

it("shows the zone level except in towns", () => {
  expect(formatZone({ id: "G1_15", level: 15, name: "Ogham Manor" })).toBe("Ogham Manor (15)");
  expect(formatZone({ id: "G2_town", level: 32, name: "The Ardura Caravan" })).toBe("The Ardura Caravan");
  expect(formatZone({ id: "G1_15", level: 15 })).toBeUndefined();
  expect(formatZone(undefined)).toBeUndefined();
});
