import { describe, expect, it } from "vitest";
import { isExternalHttpUrl, isSamePage, reachableBounds } from "../window-guard";

describe("isSamePage", () => {
  const dev = "http://127.0.0.1:5173";
  const packaged = "file:///C:/Users/J%C3%B6rg%20B/app.asar/dist/index.html";

  it("allows reloads of the app's own page in every window", () => {
    expect(isSamePage("http://127.0.0.1:5173/", dev)).toBe(true);
    expect(isSamePage("http://127.0.0.1:5173/?t=1#/overlay", dev)).toBe(true);
    expect(isSamePage("file:///c:/Users/Jörg B/app.asar/dist/index.html#/overlay", packaged)).toBe(true);
  });

  it("refuses everything else", () => {
    expect(isSamePage("http://127.0.0.1:5174/", dev)).toBe(false);
    expect(isSamePage("https://pobb.in/abc", packaged)).toBe(false);
    expect(isSamePage("file:///C:/Users/evil.html", packaged)).toBe(false);
    expect(isSamePage("file://server/C:/Users/J%C3%B6rg%20B/app.asar/dist/index.html", packaged)).toBe(false);
    expect(isSamePage("data:text/html,hi", packaged)).toBe(false);
    expect(isSamePage("not a url", packaged)).toBe(false);
  });

  it("only opens http and https outside", () => {
    expect(isExternalHttpUrl("https://pobb.in/abc")).toBe(true);
    expect(isExternalHttpUrl("file:///C:/Windows/System32/calc.exe")).toBe(false);
    expect(isExternalHttpUrl("ms-settings:display")).toBe(false);
  });
});

describe("reachableBounds", () => {
  const primary = { x: 0, y: 0, width: 1920, height: 1040 };
  const left = { x: -1920, y: 0, width: 1920, height: 1080 };
  const size = { width: 1460, height: 920 };

  it("keeps a window that can be grabbed", () => {
    for (const saved of [{ x: 200, y: 60, ...size }, { x: -8, y: -8, width: 1936, height: 1056 }, { x: 1780, y: 900, ...size }]) {
      expect(reachableBounds(saved, [primary])).toEqual(saved);
    }
    expect(reachableBounds({ x: -1800, y: 40, ...size }, [primary, left])).toBeDefined();
  });

  it("drops bounds on a missing display, off screen or damaged", () => {
    expect(reachableBounds({ x: -1800, y: 40, ...size }, [primary])).toBeUndefined();
    expect(reachableBounds({ x: -32000, y: -32000, width: 160, height: 28 }, [primary])).toBeUndefined();
    // The window overlaps the display, but its title bar is above or below it.
    expect(reachableBounds({ x: 100, y: -500, ...size }, [primary])).toBeUndefined();
    expect(reachableBounds({ x: 100, y: 1035, ...size }, [primary])).toBeUndefined();
    expect(reachableBounds({ x: 100, y: 100, width: 1460 }, [primary])).toBeUndefined();
    expect(reachableBounds(undefined, [primary])).toBeUndefined();
  });
});
