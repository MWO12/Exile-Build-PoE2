// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppState } from "@/domain/models";
import { createImportedBuild } from "@/services/importer";
import { ALL_LOADOUTS, checkItemText } from "@/services/item-check";
import { I18nProvider, t } from "@/i18n";
import { slotLabelWithSwap } from "@/components/poe2/GearView";
import { ItemCheckView } from "@/views/ItemCheckWindow";
import { DEFAULT_ITEM_CHECK, reducer } from "../app-store";

/** P9 in the store and in the popup: settings, priorities per slot, and what the popup shows. */

const FIXTURES = path.join(__dirname, "..", "..", "services", "__tests__", "fixtures");
const XML = readFileSync(path.join(FIXTURES, "pob2", "sorceress-stormweaver-1_0.xml"), "utf8");
const BODY = readFileSync(path.join(FIXTURES, "items", "rare-body-fractured-desecrated.txt"), "utf8");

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

describe("item check settings", () => {
  it("start on, and stay within their limits", () => {
    expect(DEFAULT_ITEM_CHECK).toEqual({ watch: true, blink: true, position: "cursor", seconds: 8, closeOnMouseMove: true });

    const set = (settings: Partial<AppState["itemCheck"]>) =>
      reducer(EMPTY, { type: "set-item-check-settings", settings }).itemCheck;
    expect(set({ watch: false }).watch).toBe(false);
    expect(set({ seconds: 1 }).seconds).toBe(3);
    expect(set({ seconds: 500 }).seconds).toBe(60);
    expect(set({ position: "bottom-left" }).position).toBe("bottom-left");
    expect(set({ position: "middle" as never }).position).toBe("cursor");
  });

  it("are filled in for a state saved before P9", () => {
    const { itemCheck: _dropped, ...old } = EMPTY;
    expect(reducer(EMPTY, { type: "hydrate", payload: old as AppState }).itemCheck).toEqual(DEFAULT_ITEM_CHECK);
  });
});

describe("stat priorities in the store", () => {
  it("are saved per scope and slot and kept when the build is fetched again", async () => {
    const state = await imported();
    const buildId = state.builds[0].id;
    const withPriorities = reducer(state, {
      type: "set-stat-priorities",
      buildId,
      scope: ALL_LOADOUTS,
      slot: "Body Armour",
      entries: [{ stat: "+# to Spirit", level: "required", min: 30 }],
    });
    expect(withPriorities.progressByBuildId[buildId].statPriorities).toEqual({
      all: { "Body Armour": [{ stat: "+# to Spirit", level: "required", min: 30 }] },
    });

    const fresh = await createImportedBuild("code", XML);
    const replaced = reducer(withPriorities, { type: "replace-build", oldBuildId: buildId, build: fresh });
    expect(replaced.progressByBuildId[fresh.id].statPriorities).toEqual(withPriorities.progressByBuildId[buildId].statPriorities);
  });
});

describe("the popup", () => {
  it("shows the slot, the fit, the marked lines and what is missing", async () => {
    const state = await imported();
    const build = state.builds[0];
    const progress = reducer(state, {
      type: "set-stat-priorities",
      buildId: build.id,
      scope: ALL_LOADOUTS,
      slot: "Body Armour",
      entries: [
        { stat: "+# to Spirit", level: "required", min: 30 },
        { stat: "+#% to Cold Resistance", level: "required" },
      ],
    }).progressByBuildId[build.id];
    const result = checkItemText(BODY, { build, progress })!;

    const html = renderToStaticMarkup(
      createElement(I18nProvider, null, createElement(ItemCheckView, { result, blink: true })),
    );

    expect(html).toContain("Body armour");
    expect(html).toContain("Chimeric Ward");
    expect(html).toContain("Required 1/2");
    expect(html).toContain("Wanted 3/4");
    expect(html).toMatch(/eb-ic-line is-required is-blink[^>]*>.*?\+36 to Spirit/);
    expect(html).toContain("36 (min. 30)");
    expect(html).toMatch(/is-missing[^>]*><span class="eb-ic-kind">Missing<\/span><span class="eb-ic-text">\+#% to Cold Resistance/);
    expect(html).toContain("Resistances: Fire 11 % · Lightning 17 %");
  });

  it("does not blink when blinking is off, and says when the client is not English", () => {
    const result = checkItemText(BODY, {})!;
    const html = renderToStaticMarkup(createElement(I18nProvider, null, createElement(ItemCheckView, { result, blink: false })));
    expect(html).not.toContain("is-blink");
    expect(html).toContain("No build chosen");

    const foreign = checkItemText("Gegenstandsklasse: Ringe\nSeltenheit: Selten\nFoo\n--------\nBar", {})!;
    expect(
      renderToStaticMarkup(createElement(I18nProvider, null, createElement(ItemCheckView, { result: foreign, blink: true }))),
    ).toContain("not in English");
  });
});

describe("slot names in the item check", () => {
  it("tell the swap weapons apart from the main set", () => {
    expect(slotLabelWithSwap("Weapon 1", t)).toBe("Main hand");
    expect(slotLabelWithSwap("Weapon 2 Swap", t)).toBe("Off hand (swap)");
    expect(slotLabelWithSwap("Ring 2", t)).toBe("Ring 2");
  });
});
