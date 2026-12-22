// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AppState } from "@/domain/models";
import { createImportedBuild } from "@/services/importer";
import { generateSearchEntries, MAX_CUSTOM_PER_SCOPE } from "@/services/search-texts";
import { DEFAULT_ITEM_CHECK, reducer } from "../app-store";

/** P10 in the store: the length setting, saved texts per build and for all, and the hotkey's cursor. */

const XML = readFileSync(
  path.join(__dirname, "..", "..", "services", "__tests__", "fixtures", "pob2", "sorceress-stormweaver-1_0.xml"),
  "utf8",
);

const EMPTY: AppState = {
  builds: [],
  selectedBuildId: null,
  progressByBuildId: {},
  activeTab: "overview",
  overlayOpacity: 85,
  nextPassive: { count: 1, writeNextFile: false, pulse: true },
  itemCheck: DEFAULT_ITEM_CHECK,
  searchTexts: { maxLength: 250, custom: [] },
  zoneCards: { enabled: true, seconds: 8 },
};

const imported = async () => reducer(EMPTY, { type: "import-build", build: await createImportedBuild("code", XML) });

describe("search settings", () => {
  it("default to 250 characters and stay within 20 to 250", () => {
    const set = (maxLength: number) => reducer(EMPTY, { type: "set-search-length", maxLength }).searchTexts.maxLength;
    expect(EMPTY.searchTexts.maxLength).toBe(250);
    expect(set(50)).toBe(50);
    expect(set(1)).toBe(20);
    expect(set(5000)).toBe(250);
    expect(set(Number.NaN)).toBe(250);
  });

  it("are filled in for a state saved before P10", () => {
    const { searchTexts: _dropped, ...old } = EMPTY;
    const state = reducer(EMPTY, { type: "hydrate", payload: old as AppState });
    expect(state.searchTexts).toEqual({ maxLength: 250, custom: [] });
  });

  it("remember the entry copied last and forget it again", () => {
    const set = reducer(EMPTY, { type: "set-search-cursor", id: "required:Boots:1:abc" });
    expect(set.searchTexts.lastId).toBe("required:Boots:1:abc");
    expect(reducer(set, { type: "set-search-cursor", id: undefined }).searchTexts.lastId).toBeUndefined();
  });
});

describe("saved search texts", () => {
  it("are kept per build or for all builds, and listed after the generated ones", async () => {
    let state = await imported();
    const buildId = state.builds[0].id;
    state = reducer(state, { type: "save-custom-search", scope: buildId, entry: { id: "b1", label: " Boots ", text: ' "movement speed" ' } });
    state = reducer(state, { type: "save-custom-search", scope: "global", entry: { id: "g1", label: "Rares", text: '"rare"' } });

    expect(state.progressByBuildId[buildId].customSearches).toEqual([{ id: "b1", label: "Boots", text: '"movement speed"' }]);
    expect(state.searchTexts.custom).toEqual([{ id: "g1", label: "Rares", text: '"rare"' }]);

    const entries = generateSearchEntries({
      build: state.builds[0],
      progress: state.progressByBuildId[buildId],
      settings: state.searchTexts,
    });
    expect(entries.slice(-2).map((entry) => [entry.scope, entry.label, entry.text])).toEqual([
      ["build", "Boots", '"movement speed"'],
      ["global", "Rares", '"rare"'],
    ]);
  });

  it("update a text by its id and delete it", async () => {
    let state = await imported();
    const buildId = state.builds[0].id;
    state = reducer(state, { type: "save-custom-search", scope: buildId, entry: { id: "b1", label: "one", text: "a" } });
    state = reducer(state, { type: "save-custom-search", scope: buildId, entry: { id: "b1", label: "two", text: "b" } });
    expect(state.progressByBuildId[buildId].customSearches).toEqual([{ id: "b1", label: "two", text: "b" }]);

    state = reducer(state, { type: "delete-custom-search", scope: buildId, id: "b1" });
    expect(state.progressByBuildId[buildId].customSearches).toBeUndefined();
  });

  it("ignore an empty text and cap how many are kept", async () => {
    let state = await imported();
    const buildId = state.builds[0].id;
    state = reducer(state, { type: "save-custom-search", scope: buildId, entry: { id: "x", label: "empty", text: "   " } });
    expect(state.progressByBuildId[buildId].customSearches).toEqual([]);

    for (let index = 0; index < MAX_CUSTOM_PER_SCOPE + 5; index += 1) {
      state = reducer(state, { type: "save-custom-search", scope: "global", entry: { id: `g${index}`, label: "", text: `t${index}` } });
    }
    expect(state.searchTexts.custom).toHaveLength(MAX_CUSTOM_PER_SCOPE);
  });

  it("survive fetching the build again", async () => {
    let state = await imported();
    const oldId = state.builds[0].id;
    state = reducer(state, { type: "save-custom-search", scope: oldId, entry: { id: "b1", label: "keep", text: "keep" } });
    const fresh = await createImportedBuild("code", XML);
    state = reducer(state, { type: "replace-build", oldBuildId: oldId, build: fresh });

    expect(state.progressByBuildId[state.builds[0].id].customSearches).toEqual([{ id: "b1", label: "keep", text: "keep" }]);
  });
});
