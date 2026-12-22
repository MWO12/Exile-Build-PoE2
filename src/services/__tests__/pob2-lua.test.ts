import { describe, expect, it } from "vitest";
// @ts-expect-error plain ES module without type declarations (shared with the build scripts)
import { parseLua, collectAssignments, evalReturnedTable, unquote, skillTypeNames } from "../../../scripts/lib/pob2.mjs";

const SKILLS = String.raw`
return function(skills, mod, flag, skill)
skills["TestSkill"] = {
	name = "Test Skill",
	color = 3,
	skillTypes = { [SkillType.Spell] = true, [SkillType.Fire] = true, },
	levels = {
		[1] = { levelRequirement = 0, spiritReservationFlat = 30, },
		[2] = { levelRequirement = -3, spiritReservationFlat = 35, },
	},
	statSets = { [1] = { stats = { mod("Damage", "INC", 10) }, label = "a\nb\\c\"d" } },
}
skills["Second"] = { name = "Second", support = true, }
end
`;

describe("PoB2 Lua evaluator", () => {
  it("collects every skills[...] assignment inside the returned function", () => {
    const rows = collectAssignments(parseLua(SKILLS), "skills");
    expect(rows.map(([id]: [string]) => id)).toEqual(["TestSkill", "Second"]);
  });

  it("evaluates data and drops function calls instead of running them", () => {
    const [[, skill]] = collectAssignments(parseLua(SKILLS), "skills");
    expect(skill.name).toBe("Test Skill");
    expect(skill.color).toBe(3);
    expect(skillTypeNames(skill.skillTypes)).toEqual(["Spell", "Fire"]);
    expect(skill.levels).toHaveLength(2);
    expect(skill.levels[1].levelRequirement).toBe(-3);
    expect(skill.statSets[0].stats).toEqual([undefined]);
  });

  it("decodes Lua string escapes", () => {
    const [[, skill]] = collectAssignments(parseLua(SKILLS), "skills");
    expect(skill.statSets[0].label).toBe('a\nb\\c"d');
    expect(unquote(String.raw`"\65\x41\u{e9}"`)).toBe("AAé");
    expect(unquote(String.raw`"keep 'quotes'"`)).toBe("keep 'quotes'");
  });

  it("turns 1..n keyed tables into 0-based arrays (callers re-key id tables)", () => {
    const table = evalReturnedTable(parseLua(`return { groups = { [1] = { x = 1 }, [2] = { x = 2 } }, sparse = { [5] = "a", [9] = "b" } }`));
    expect(Array.isArray(table.groups)).toBe(true);
    expect(table.groups[0].x).toBe(1);
    expect(Array.isArray(table.sparse)).toBe(false);
    expect(table.sparse).toEqual({ "5": "a", "9": "b" });
  });
});
