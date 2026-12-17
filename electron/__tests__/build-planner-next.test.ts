import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildPlannerDir,
  isOwnNextFile,
  NEXT_FILE_AUTHOR,
  NEXT_FILE_SUFFIX,
  nextFileName,
  parseNextFile,
  removeNextFile,
  writeNextFile,
} from "../build-planner";
import * as exportService from "../../src/services/build-planner-export";

let root: string;
let dir: string;
const next = (name = "Lich", passives: string[] = ["spells18"]) =>
  JSON.stringify({ name: `${name}${NEXT_FILE_SUFFIX}`, author: NEXT_FILE_AUTHOR, passives: passives.map((id) => ({ id })) });
const file = (content = next()) => parseNextFile(content);
const read = (name: string) => fs.readFileSync(path.join(dir, name), "utf8");

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "planner-next-"));
  dir = buildPlannerDir(root);
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

it("uses the same markers as the renderer", () => {
  expect(NEXT_FILE_AUTHOR).toBe(exportService.NEXT_FILE_AUTHOR);
  expect(NEXT_FILE_SUFFIX).toBe(exportService.NEXT_FILE_SUFFIX);
});

describe("writeNextFile", () => {
  it("creates the folder, overwrites its own file and skips unchanged content", () => {
    expect(writeNextFile(dir, file())).toEqual({ fileName: "Lich - Next.build", status: "written" });
    expect(writeNextFile(dir, file())).toEqual({ fileName: "Lich - Next.build", status: "unchanged" });
    const newer = next("Lich", ["spells19"]);
    expect(writeNextFile(dir, file(newer)).status).toBe("written");
    expect(read("Lich - Next.build")).toBe(newer);
    expect(fs.readdirSync(dir)).toEqual(["Lich - Next.build"]);
  });

  it("never replaces a file it did not write", () => {
    fs.mkdirSync(dir, { recursive: true });
    const foreign = [
      JSON.stringify({ name: "Lich - Next", author: "someone", passives: [] }),
      JSON.stringify({ name: "Lich", author: NEXT_FILE_AUTHOR }),
      "not json",
    ];

    for (const content of foreign) {
      fs.writeFileSync(path.join(dir, "Lich - Next.build"), content);
      expect(writeNextFile(dir, file())).toEqual({ fileName: "Lich - Next.build", status: "foreign" });
      expect(read("Lich - Next.build")).toBe(content);
    }
  });

  it("writes under a temporary name and renames it, leaving nothing behind on failure", () => {
    const rename = vi.spyOn(fs, "renameSync");
    writeNextFile(dir, file());
    expect(rename).toHaveBeenCalledTimes(1);
    const [from, to] = rename.mock.calls[0] as [string, string];
    expect(path.dirname(from)).toBe(dir);
    expect(from.endsWith(".tmp")).toBe(true);
    expect(to).toBe(path.join(dir, "Lich - Next.build"));

    rename.mockImplementationOnce(() => {
      throw new Error("disk full");
    });
    expect(() => writeNextFile(dir, file(next("Lich", ["spells20"])))).toThrow("disk full");
    expect(fs.readdirSync(dir)).toEqual(["Lich - Next.build"]);
    expect(read("Lich - Next.build")).toBe(next());
  });
});

describe("removeNextFile", () => {
  it("removes only its own file", () => {
    expect(removeNextFile(dir, "Lich - Next")).toEqual({ fileName: "Lich - Next.build", status: "missing" });
    writeNextFile(dir, file());
    fs.writeFileSync(path.join(dir, "Druid - Next.build"), '{"name":"Druid - Next"}');
    expect(removeNextFile(dir, "Druid - Next").status).toBe("foreign");
    expect(removeNextFile(dir, "Lich - Next").status).toBe("removed");
    expect(fs.readdirSync(dir)).toEqual(["Druid - Next.build"]);
  });
});

it("keeps the suffix in safe file names", () => {
  expect(nextFileName("Lich - Next")).toBe("Lich - Next.build");
  expect(nextFileName("Lich")).toBe("Lich - Next.build");
  expect(nextFileName("..\\evil/x - Next")).toBe("-evil-x - Next.build");
  expect(nextFileName(`${"a".repeat(500)} - Next`)).toBe(`${"a".repeat(113)} - Next.build`);
  expect(nextFileName("CON - Next")).toBe("Build CON - Next.build");
});

it("accepts only marked Next builds from the renderer", () => {
  for (const value of [null, 1, "no json", '{"name":"x"}', JSON.stringify({ name: "x - Next", author: "y" })]) {
    expect(() => parseNextFile(value)).toThrow();
  }
  expect(isOwnNextFile(next())).toBe(true);
  expect(isOwnNextFile('{"name":"Lich - Next"}')).toBe(false);
});
