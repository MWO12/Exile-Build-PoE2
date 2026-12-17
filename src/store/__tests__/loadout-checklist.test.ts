// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OverviewView } from "@/components/poe2/OverviewView";
import type { AppState, Build, PobData } from "@/domain/models";
import { I18nProvider } from "@/i18n";
import { createChallengeBuild } from "@/services/challenge/challenge-build";
import { createImportedBuild } from "@/services/importer";
import { getActivePobItemSet, getActivePobSkillGroups } from "@/services/pob-selectors";
import { describeSkills } from "@/services/pob2-view";
import { reducer } from "../app-store";
import { getCurrentStage, getPinnedItems } from "../selectors";

/** The checklist, the summary and the cards are data of the build and follow the selected loadout. */

const FIXTURES = path.join(__dirname, "..", "..", "services", "__tests__", "fixtures", "pob2");
const readFixture = (name: string) => readFileSync(path.join(FIXTURES, `${name}.xml`), "utf8");
const MONK = "monk-leveling-loadouts-0_4";
const NOTES = ["Level up with Glacial Cascade until level 6", "Ascendancy: Trial of the Sekhemas"];
const OPEN_NOTES = "Open the exact PoB notes to review the phase";

const EMPTY: AppState = {
  builds: [],
  selectedBuildId: null,
  progressByBuildId: {},
  activeTab: "overview",
  overlayOpacity: 85,
};

const withBuild = (build: Build) => reducer(EMPTY, { type: "import-build", build });
const importXml = async (xml: string) => withBuild(await createImportedBuild("code", xml));
const buildOf = (state: AppState) => state.builds[0] as Build & { pob: PobData };
const progressOf = (state: AppState) => state.progressByBuildId[buildOf(state).id];
const checklistOf = (state: AppState) => getCurrentStage(buildOf(state), progressOf(state)).checklist;
const textsOf = (state: AppState) => checklistOf(state).map((item) => item.text);
const idsOf = (state: AppState) => checklistOf(state).map((item) => item.id.replace(`${buildOf(state).id}-stage-1-`, ""));
const gearSetOf = (state: AppState) => getActivePobItemSet(buildOf(state).pob)!.title;

const select = (state: AppState, specId: string) =>
  reducer(state, { type: "set-pob-tree-spec", buildId: buildOf(state).id, specId });
const toggle = (state: AppState, text: string) =>
  reducer(state, {
    type: "toggle-checklist",
    buildId: buildOf(state).id,
    itemId: checklistOf(state).find((item) => item.text === text)!.id,
  });
const tickedOf = (state: AppState) =>
  checklistOf(state)
    .filter((item) => progressOf(state).completedChecklistIds.includes(item.id))
    .map((item) => item.text);

/** The monk with another skill in place of the main skill, in the loadout "ATO 1" only. */
const changeFirstSkillSet = (from: string, to: string) =>
  readFixture(MONK).replace(/<SkillSet title="ATO 1"[\s\S]*?<\/SkillSet>/, (set) => {
    expect(set).toContain(from);
    return set.replaceAll(from, to);
  });

describe("switching the loadout", () => {
  it.each([
    ["1", "ATO 1", "ATO 1"],
    ["2", "ATO 2", "ATO 2"],
    ["3", "ATO 3", "ATO 3"],
    ["4", "ATO 4", "ATO 4"],
    // The author mistyped the tree; the sets are still matched.
    ["5", "INTERDULIO", "INTERLUDIO"],
  ])("describes monk loadout %s (%s) everywhere", async (specId, tree, gear) => {
    const imported = await importXml(readFixture(MONK));
    // Start from another loadout, so that the last one is a switch as well.
    const state = select(select(imported, specId === "1" ? "2" : "1"), specId);
    const build = buildOf(state);

    expect(textsOf(state)).toEqual([
      ...NOTES,
      `Follow tree ${tree}`,
      "Set up main skill Staggering Palm",
      `Review gear from set ${gear}`,
      OPEN_NOTES,
    ]);
    expect(gearSetOf(state)).toBe(gear);
    expect(build.stages[0].title).toBe(tree);
    expect(build.stages[0].gems[0].notes).toContain(gear);
    expect(build.labs.map((card) => card.ascendancyChoice)).toContain(gear);
    expect(progressOf(state).currentStageId).toBe(build.stages[0].id);
    expect(build.stages[0].id).toBe(buildOf(imported).stages[0].id);
  });

  it("names the gear set of the Gear tab in every warrior loadout", async () => {
    let state = await importXml(readFixture("warrior-warbringer-loadouts-0_5"));
    const trees = buildOf(state).pob.treeSpecs;

    expect(trees).toHaveLength(4);

    for (const spec of trees) {
      state = select(state, spec.id);
      expect(textsOf(state)[0]).toBe(`Follow tree ${spec.title}`);
      expect(textsOf(state)).toContain(`Review gear from set ${gearSetOf(state)}`);
      expect(gearSetOf(state)).toBe(spec.title);
      expect(buildOf(state).summary.nextUpgrade).toBe(`Follow tree ${spec.title}`);
    }
  });

  it("follows a level change that suggests another loadout", async () => {
    const xml = ["1", "20", "40", "55"].reduce(
      (text, level, index) => text.replaceAll(`title="ATO ${index + 1}"`, `title="Monk level ${level}"`),
      readFixture(MONK),
    );
    const imported = await importXml(xml);
    const setLevel = (state: AppState, level: number) =>
      reducer(state, { type: "set-player-level", buildId: buildOf(state).id, level });
    const at42 = setLevel(imported, 42);
    const at21 = setLevel(at42, 21);

    expect(textsOf(imported)).toContain("Follow tree INTERDULIO");
    expect(textsOf(at42)).toEqual(
      expect.arrayContaining(["Follow tree Monk level 40", "Review gear from set Monk level 40"]),
    );
    expect(textsOf(at21)).toEqual(
      expect.arrayContaining(["Follow tree Monk level 20", "Review gear from set Monk level 20"]),
    );
    // Nothing to rebuild while the suggested loadout stays the same.
    expect(buildOf(setLevel(at21, 22))).toBe(buildOf(at21));
  });
});

describe("main skill of the loadout", () => {
  it.each([
    ["does not have it", 'nameSpec="Staggering Palm"', 'nameSpec="Ice Strike"'],
    ["has it switched off", 'enabled="true"', 'enabled="false"'],
  ])("is not named when the skill set %s", async (_case, from, to) => {
    const imported = await importXml(changeFirstSkillSet(from, to));
    const first = select(imported, "1");
    const second = select(first, "2");

    expect(textsOf(imported)).toContain("Set up main skill Staggering Palm");
    expect(textsOf(first)).toContain("Check the active PoB skill set");
    expect(textsOf(first).join()).not.toContain("Staggering Palm");
    expect(buildOf(first).summary.playstyle).toBe("Exact Path of Building import.");
    expect(buildOf(first).stages[0].gems.some((gem) => gem.category === "main")).toBe(false);
    expect(textsOf(second)).toContain("Set up main skill Staggering Palm");
  });

  it("decides the heading above the remaining skills", async () => {
    const imported = await importXml(changeFirstSkillSet('nameSpec="Staggering Palm"', 'nameSpec="Ice Strike"'));
    const headings = (state: AppState) => {
      const { pob } = buildOf(state);
      const markup = renderToStaticMarkup(
        createElement(
          I18nProvider,
          null,
          createElement(OverviewView, {
            skills: describeSkills(getActivePobSkillGroups(pob), pob.mainSkill),
            uniques: [],
            notes: "",
            checklist: { stage: buildOf(state).stages[0], progress: progressOf(state) },
          }),
        ),
      );

      return [...markup.matchAll(/<h3>([^<]*)<\/h3>/g)].map((match) => match[1]);
    };

    expect(headings(imported)).toEqual(["Main skill", "Other skills"]);
    expect(headings(select(imported, "1"))).toEqual(["Skills"]);
  });
});

describe("progress", () => {
  it("keeps ticks per loadout and those of the notes in all of them", async () => {
    const third = select(await importXml(readFixture(MONK)), "3");
    const ticked = ["Follow tree ATO 3", "Review gear from set ATO 3", NOTES[0], OPEN_NOTES].reduce(toggle, third);
    const fourth = select(ticked, "4");

    expect(tickedOf(fourth)).toEqual([NOTES[0], OPEN_NOTES]);
    expect(tickedOf(select(fourth, "3"))).toEqual([
      NOTES[0],
      "Follow tree ATO 3",
      "Review gear from set ATO 3",
      OPEN_NOTES,
    ]);
  });

  it("lets the hotkeys act on the selected loadout", async () => {
    const third = NOTES.reduce(toggle, select(await importXml(readFixture(MONK)), "3"));
    const buildId = buildOf(third).id;
    const pinned = reducer(third, { type: "toggle-pin-next-objective", buildId });
    const marked = reducer(select(pinned, "4"), { type: "mark-next-objective", buildId });
    const pinsOf = (state: AppState) => getPinnedItems(buildOf(state), progressOf(state)).map((item) => item.text);

    expect(tickedOf(marked)).toEqual([...NOTES, "Follow tree ATO 4"]);
    expect(pinsOf(marked)).toEqual([]);
    expect(tickedOf(select(marked, "3"))).toEqual(NOTES);
    expect(pinsOf(select(marked, "3"))).toEqual(["Follow tree ATO 3"]);
  });

  it("survives a restart", async () => {
    const ticked = toggle(select(await importXml(readFixture(MONK)), "3"), "Follow tree ATO 3");
    const reloaded = reducer(EMPTY, { type: "hydrate", payload: JSON.parse(JSON.stringify(ticked)) });

    expect(buildOf(reloaded).stages).toEqual(buildOf(ticked).stages);
    expect(tickedOf(reloaded)).toEqual(["Follow tree ATO 3"]);
  });
});

describe("checklist ids", () => {
  it("carry the spec id where they belong to a loadout", async () => {
    const state = select(await importXml(readFixture(MONK)), "3");

    expect(idsOf(state)).toEqual([
      "check-1",
      "check-2",
      "check-spec-3-tree",
      "check-spec-3-skill",
      "check-spec-3-gear",
      "check-6",
    ]);
  });

  it("do not shift when a note says the same as a loadout entry", async () => {
    const xml = readFixture(MONK).replace("</Notes>", "\nFollow tree ATO 3\n\n</Notes>");
    const third = select(await importXml(xml), "3");
    const fourth = select(third, "4");

    expect(idsOf(third)).toEqual(["check-1", "check-2", "check-3", "check-spec-3-skill", "check-spec-3-gear", "check-7"]);
    expect(idsOf(fourth)).toEqual([
      "check-1",
      "check-2",
      "check-3",
      "check-spec-4-tree",
      "check-spec-4-skill",
      "check-spec-4-gear",
      "check-7",
    ]);
    expect(textsOf(third).at(-1)).toBe(OPEN_NOTES);
    expect(textsOf(fourth).at(-1)).toBe(OPEN_NOTES);
  });

  it.each(["witch-lich-1_0", "sorceress-stormweaver-1_0", "druid-oracle-0_5"])(
    "stay plain numbers for the single loadout of %s",
    async (name) => {
      expect(idsOf(await importXml(readFixture(name)))).toEqual(["check-1", "check-2", "check-3"]);
    },
  );

  it("stay consecutive in a single loadout when a note repeats an entry", async () => {
    // Only the first of the monk's trees, plus a note equal to its entry.
    const xml = readFixture(MONK)
      .replace(/(<Spec [\s\S]*?<\/Spec>)[\s\S]*<\/Tree>/, "$1</Tree>")
      .replace("</Notes>", "\nFollow tree ATO 1\n\n</Notes>");
    const state = await importXml(xml);

    expect(buildOf(state).pob.treeSpecs).toHaveLength(1);
    expect(textsOf(state)).toEqual([
      ...NOTES,
      "Follow tree ATO 1",
      "Set up main skill Staggering Palm",
      "Review gear from set ATO 1",
      OPEN_NOTES,
    ]);
    expect(idsOf(state)).toEqual(["check-1", "check-2", "check-3", "check-4", "check-5", "check-6"]);
  });
});

describe("challenge builds", () => {
  it("are not regenerated on a switch or a level change", () => {
    const rolled = createChallengeBuild("hard", "8F3K22");
    const [spec] = rolled.pob!.treeSpecs;
    const build: Build = {
      ...rolled,
      // A second tree with a level in its title, so that both actions really switch.
      pob: { ...rolled.pob!, treeSpecs: [spec, { ...spec, id: "other", title: "Level 1", isActive: false }] },
    };
    const state = withBuild(build);
    const switched = select(state, "other");
    const levelled = reducer(state, { type: "set-player-level", buildId: build.id, level: 50 });

    for (const next of [buildOf(switched), buildOf(levelled)]) {
      expect(next).toEqual({ ...build, pob: { ...build.pob, activeTreeSpecId: "other" } });
      expect(next.stages).toBe(build.stages);
      expect(next.summary).toBe(build.summary);
      expect(next.labs).toBe(build.labs);
    }
  });
});
