import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** P12: third-party data keeps its own licence, and every file names where it comes from. */

const root = path.resolve(__dirname, "../../../data/community");
const read = (name: string) => fs.readFileSync(path.join(root, name), "utf8");

/** Data files without a row in the sources table; documentation and licence texts need none. */
function unlisted(files: string[], sources: string) {
  const rows = sources.split("\n").filter((line) => line.startsWith("|"));
  return files
    .map((file) => file.replace(/\\/g, "/"))
    .filter((file) => !/(^|\/)(README\.md|SOURCES\.md|LICENSE[^/]*)$/.test(file))
    .filter((file) => !rows.some((row) => row.split("|")[1].replace(/`/g, "").trim() === file));
}

describe("data/community", () => {
  it("carries the text of its own licence", () => {
    expect(read("LICENSE")).toContain("Attribution-NonCommercial-ShareAlike 3.0 Unported");
  });

  it("lists every data file in SOURCES.md", () => {
    const files = fs
      .readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)));

    expect(files).toContain("SOURCES.md");
    expect(unlisted(files, read("SOURCES.md"))).toEqual([]);
  });

  it("notices a file without a row", () => {
    const sources = "Example: zones/act2.json\n| `zones/act1.json` | link | author | CC BY-NC-SA 3.0 | 2026-12-21 | none |";
    expect(unlisted(["zones/act1.json", "zones/act2.json", "zones/README.md"], sources)).toEqual(["zones/act2.json"]);
  });
});
