import { readFileSync } from "node:fs";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: { getPath: () => "/tmp/exile-build-poe-test" } }));

import { assertPobXml, decodePobCodeToXml, normalizePobLink } from "../pob-source";

describe("decodePobCodeToXml", () => {
  const xml = readFileSync(
    path.join(__dirname, "../../src/services/__tests__/fixtures/pob2/witch-lich-1_0.xml"),
    "utf8",
  );
  const code = deflateSync(xml).toString("base64url");

  it("decodes a PoB2 export code", () => {
    expect(decodePobCodeToXml(code)).toBe(xml);
  });

  it("ignores line breaks added by a forum or chat", () => {
    expect(decodePobCodeToXml(code.replace(/(.{80})/g, "$1\n"))).toBe(xml);
  });

  it("rejects text that is not an export code", () => {
    expect(() => decodePobCodeToXml("hello world")).toThrow(/decompress/i);
    expect(() => decodePobCodeToXml("  ")).toThrow(/empty/i);
  });
});

describe("assertPobXml", () => {
  it("accepts the PoB2 root element and rejects other XML", () => {
    expect(assertPobXml(" <PathOfBuilding2></PathOfBuilding2> ")).toBe("<PathOfBuilding2></PathOfBuilding2>");
    expect(() => assertPobXml("<html></html>")).toThrow(/valid Path of Building/);
  });
});

describe("normalizePobLink", () => {
  it.each([
    ["https://pobb.in/mXimQTD9K2Wv", "https://pobb.in/mXimQTD9K2Wv/raw"],
    ["pobb.in/mXimQTD9K2Wv", "https://pobb.in/mXimQTD9K2Wv/raw"],
    ["https://pobb.in/mXimQTD9K2Wv/raw", "https://pobb.in/mXimQTD9K2Wv/raw"],
    ["https://poe.ninja/poe2/pob/1a2b3", "https://poe.ninja/poe2/pob/raw/1a2b3"],
    ["https://poe2.ninja/pob/1a2b3", "https://poe.ninja/poe2/pob/raw/1a2b3"],
    ["https://pob.codes/b/yZ9c3THBbaA", "https://api.pob.codes/yZ9c3THBbaA/raw"],
    ["https://poe2db.tw/us/pob/abc", "https://poe2db.tw/pob/abc/raw"],
    ["https://pastebin.com/AbC123", "https://pastebin.com/raw/AbC123"],
    ["https://www.pastebin.com/raw/AbC123", "https://pastebin.com/raw/AbC123"],
    ["https://rentry.co/abc", "https://rentry.co/paste/abc/raw"],
  ])("%s", (link, expected) => {
    expect(normalizePobLink(link)).toBe(expected);
  });

  it("rejects hosts that are not build-sharing sites", () => {
    expect(() => normalizePobLink("https://example.com/build.xml")).toThrow(/^.*example\.com.*not supported.*$/);
    expect(() => normalizePobLink("https://pobb.in.evil.example/abc")).toThrow(/not supported/);
  });

  it("rejects every scheme but https", () => {
    for (const link of ["http://pobb.in/abc", "ftp://pobb.in/abc", "file:///C:/build.xml"]) {
      expect(() => normalizePobLink(link)).toThrow(/https/);
    }
  });

  it("never turns a Maxroll link into a request", () => {
    for (const link of ["https://maxroll.gg/poe2/pob/abc", "planners.maxroll.gg/x", "https://www.maxroll.gg/"]) {
      expect(() => normalizePobLink(link)).toThrow(/Maxroll/);
    }
  });

  it("rejects character pages that are not PoB links", () => {
    expect(() => normalizePobLink("https://poe.ninja/poe2/builds/runes/character/a/b")).toThrow(/does not point/);
  });
});
