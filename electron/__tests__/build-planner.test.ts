import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildPlannerDir, parsePlannerFiles, toFileStem, writePlannerFiles } from "../build-planner";

let dir: string;
const file = (name: string, content = '{"name":"x"}') => ({ name, content });
const read = (name: string) => fs.readFileSync(path.join(dir, name), "utf8");

beforeEach(() => {
  dir = buildPlannerDir(fs.mkdtempSync(path.join(os.tmpdir(), "planner-")));
});
afterEach(() => fs.rmSync(path.resolve(dir, "../../.."), { recursive: true, force: true }));

describe("writePlannerFiles", () => {
  it("creates the folder, separates equal names and leaves no temporary files", async () => {
    const ask = vi.fn();
    expect(await writePlannerFiles(dir, [file("A"), file("a")], ask)).toEqual(["A.build", "a (2).build"]);
    expect(fs.readdirSync(dir).sort()).toEqual(["A.build", "a (2).build"]);
    expect(ask).not.toHaveBeenCalled();
  });

  it("does not ask when the file already has this content", async () => {
    const ask = vi.fn();
    await writePlannerFiles(dir, [file("A")], ask);
    expect(await writePlannerFiles(dir, [file("A")], ask)).toEqual(["A.build"]);
    expect(ask).not.toHaveBeenCalled();
  });

  it("asks before replacing: cancel, keep both, replace", async () => {
    await writePlannerFiles(dir, [file("A", "old")], vi.fn());
    expect(await writePlannerFiles(dir, [file("B", "new"), file("A", "new")], async () => "cancel")).toBeNull();
    expect(fs.readdirSync(dir)).toEqual(["A.build"]);
    expect(read("A.build")).toBe("old");
    expect(await writePlannerFiles(dir, [file("A", "new")], async () => "keep-both")).toEqual(["A (2).build"]);
    expect([read("A.build"), read("A (2).build")]).toEqual(["old", "new"]);
    const ask = vi.fn(async () => "replace" as const);
    await writePlannerFiles(dir, [file("A", "newer")], ask);
    expect(ask).toHaveBeenCalledWith(["A.build"]);
    expect(read("A.build")).toBe("newer");
  });
});

it("makes safe file names", () => {
  expect(toFileStem("..\\..\\evil/name: <x>?")).toBe("-..-evil-name- -x--");
  expect(toFileStem("CON")).toBe("Build CON");
  expect(toFileStem(" ... ")).toBe("Build");
  expect(toFileStem("a".repeat(500))).toHaveLength(120);
});

it("rejects anything that is not a list of builds", () => {
  for (const value of [null, [], [{ name: "x" }], [file("x", "{}")], [file("x", "no json")]]) {
    expect(() => parsePlannerFiles(value)).toThrow();
  }
  expect(parsePlannerFiles([file("x")])).toEqual([file("x")]);
});
