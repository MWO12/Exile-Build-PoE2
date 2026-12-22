// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { clickCell, ZoneRecorder } from "@/components/poe2/ZoneRecorder";
import { ZoneCardView } from "@/components/poe2/ZoneCard";
import { validateZoneMap, type ZoneMap } from "@/domain/zones";
import { directionOf, layoutMap, nextNoteId, normalizeZoneNotes, placeLabels, turnPoint, variantFromMap } from "@/services/zone-map";
import { AppStoreProvider, STORAGE_KEY } from "@/store/app-store";
import { I18nProvider, setLocale } from "@/i18n";
import { findZone } from "@/services/zones";

/** P11: drawn zone maps: geometry, the player's own maps, the card and the form. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMPTY: ZoneMap = { area: Array.from({ length: 7 }, () => ".".repeat(10)), points: [], paths: [] };
const map = (): ZoneMap => ({
  area: ["#.........", "#.........", "#.........", "##########", "..........", "..........", ".........."],
  points: [
    { type: "entry", x: 0.5, y: 0.5 },
    { type: "exit", x: 9.5, y: 3.5, label: "Next Zone" },
  ],
  paths: [{ main: true, points: [[0.5, 0.5], [0.5, 3.5], [9.5, 3.5]] }],
});

let root: Root | undefined;
let host: HTMLElement;

async function render(node: ReactNode) {
  if (!root) {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  }
  await act(async () => root!.render(createElement(I18nProvider, null, node)));
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
  window.localStorage.clear();
  setLocale("en");
});

describe("validateZoneMap", () => {
  it("accepts a map and names what is wrong with others", () => {
    expect(validateZoneMap(map())).toEqual([]);
    expect(validateZoneMap({ ...map(), area: ["###"] }).join()).toContain("area");
    expect(validateZoneMap({ ...map(), points: [] }).join()).toContain("one entry");
    expect(validateZoneMap({ ...map(), points: [map().points[0]] }).join()).toContain("exit or a boss");
    expect(validateZoneMap({ ...map(), points: [...map().points, { type: "exit", x: 1, y: 1 }] }).join()).toContain("more than one");
    expect(validateZoneMap({ ...map(), points: [...map().points, { type: "side", x: 11, y: 1 }] }).join()).toContain("points[2]");
    expect(validateZoneMap({ ...map(), paths: [{ points: [[1, 1]] }] }).join()).toContain("paths[0]");
    expect(validateZoneMap(null)).toHaveLength(1);
  });
});

describe("maps with an outline", () => {
  const outlined = (): ZoneMap => ({
    size: [4, 8],
    area: [],
    outline: [[[0, 0], [4, 0], [4, 8], [0, 8]], [[1, 1], [2, 1], [2, 2]]],
    points: [{ type: "entry", x: 2, y: 8 }, { type: "exit", x: 4, y: 0, maybe: true }, { type: "exit", x: 0, y: 0, maybe: true }],
    paths: [],
  });

  it("have their own size and may name several places", () => {
    expect(validateZoneMap(outlined())).toEqual([]);
    expect(layoutMap(outlined(), { turns: 1, mirrored: false })).toMatchObject({ width: 80, height: 40, outline: expect.stringMatching(/^M80 0L80 40L0 40L0 0Z/) });
    expect(variantFromMap("A", outlined())).toMatchObject({ entry: "S", exit: "NE" });
  });

  it("are refused when something does not fit", () => {
    const problems = (change: object) => validateZoneMap({ ...outlined(), ...change }).join();
    expect(problems({ size: [4, 80] })).toContain("size");
    expect(problems({ outline: [[[0, 0], [5, 0], [4, 8]]] })).toContain("outline");
    expect(problems({ outline: [] })).toContain("outline");
    expect(problems({ area: map().area })).toContain("area");
    expect(problems({ points: [{ type: "entry", x: 2, y: 8 }] })).toContain("exit or a boss");
    const exits = (label?: string) => [{ type: "entry", x: 2, y: 8 }, { type: "exit", x: 0, y: 0, label: "A" }, { type: "exit", x: 4, y: 0, label }];
    expect(problems({ points: exits() })).toContain("more than one");
    expect(problems({ points: exits("B") })).toBe("");
  });
});

describe("geometry", () => {
  it("turns clockwise after mirroring, and four turns are none", () => {
    expect(turnPoint([0, 0], { turns: 1, mirrored: false })).toEqual([7, 0]);
    expect(turnPoint([0, 0], { turns: 2, mirrored: false })).toEqual([10, 7]);
    expect(turnPoint([2, 1], { turns: 4, mirrored: false })).toEqual([2, 1]);
    expect(turnPoint([2, 1], { turns: 0, mirrored: true })).toEqual([8, 1]);
  });

  it("swaps the sides of the picture with a quarter turn", () => {
    expect(layoutMap(map(), { turns: 0, mirrored: false })).toMatchObject({ width: 100, height: 70 });
    expect(layoutMap(map(), { turns: 1, mirrored: false })).toMatchObject({ width: 70, height: 100 });
  });

  it("names the side of the map a point is on", () => {
    expect(directionOf([5, 0.3])).toBe("N");
    expect(directionOf([9.5, 3.5])).toBe("E");
    expect(directionOf([0.5, 6.5])).toBe("SW");
    expect(directionOf([0.3, 3.4])).toBe("W");
  });

  it("keeps labels inside the picture and off each other", () => {
    const frame = { x: 0, y: 0, width: 100, height: 70 };
    const at: Array<[number, number]> = [[50, 35], [52, 37], [98, 2]];
    const [a, b, c] = placeLabels(at.map((point) => ({ text: "Ogham Farmlands", at: point })), at, [], frame);
    expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    expect(c.x + c.width).toBeLessThanOrEqual(100);
    expect(c.y).toBeGreaterThanOrEqual(0);
  });
});

describe("own maps", () => {
  it("drops stored maps that cannot be drawn and works out the directions itself", () => {
    const stored = { G1_1: [{ id: "1", map: map(), entry: {}, note_de: {} }, { id: "2", map: {} }, { id: "1", map: map() }, null], G1_2: "x", G1_3: [] };
    const notes = normalizeZoneNotes(stored);
    expect(Object.keys(notes)).toEqual(["G1_1"]);
    expect(notes.G1_1).toEqual([variantFromMap("1", map())]);
    expect(notes.G1_1[0]).toMatchObject({ entry: "NW", exit: "E" });
    expect(nextNoteId(notes.G1_1)).toBe("2");
    for (const odd of [null, [], "x", 5]) expect(normalizeZoneNotes(odd)).toEqual({});
  });

  it("clicks: area on and off, one entry only, a second click removes a point, the way grows", () => {
    let next = clickCell(EMPTY, "area", 2, 1);
    expect(next.area[1]).toBe("..#.......");
    next = clickCell(next, "entry", 2, 1);
    next = clickCell(next, "entry", 4, 1);
    expect(next.points).toEqual([{ type: "entry", x: 4.5, y: 1.5 }]);
    expect(next.area[1]).toBe("..#.#.....");
    expect(clickCell(next, "entry", 4, 1).points).toEqual([]);
    expect(clickCell(next, "area", 4, 1).points).toEqual([]);
    next = clickCell(clickCell(clickCell(next, "way", 4, 1), "way", 4, 1), "way", 6, 1);
    expect(next.paths).toEqual([{ main: true, points: [[4.5, 1.5], [6.5, 1.5]] }]);
  });
});

describe("the card with maps", () => {
  it("still names the source of data whose licence asks for it", async () => {
    await render(card({ zone: { ...findZone("G1_4")!, license: "CC BY-NC-SA 3.0", author: "Someone" } }));
    expect(host.textContent).toContain("Source: Someone, CC BY-NC-SA 3.0");
  });

  const card = (props: object) => createElement(ZoneCardView, { area: { id: "G1_4", name: "The Grelwood", level: 4 }, locale: "en", ...props });
  const button = (text: string) => [...host.querySelectorAll("button")].find((entry) => entry.textContent === text)!;

  it("shows the recorded maps of a zone without a source note, one large and all to choose from", async () => {
    await render(card({ zone: findZone("G1_4") }));
    expect(host.querySelectorAll(".eb-map:not(.is-small)")).toHaveLength(1);
    expect(host.querySelectorAll(".eb-map-choice button")).toHaveLength(3);
    expect(host.textContent).toContain("The Red Vale");
    expect(host.textContent).not.toMatch(/Source|Community/);
    expect(host.textContent).toContain("Possible place");
    expect(host.textContent).not.toContain("Alzucard");
    expect(host.textContent).not.toContain("No data yet");
    await act(async () => host.querySelectorAll<HTMLElement>(".eb-map-choice button")[1].click());
    expect(host.querySelector(".eb-map-head")?.textContent).toContain("Map B");
    expect(host.textContent).not.toMatch(/Source|Alzucard/);
    expect(host.textContent).toContain("From a single recording.");
  });

  it("mirrors what is on screen, also after a turn", async () => {
    await render(card({ zone: undefined, notes: [variantFromMap("1", map())!] }));
    const entry = () => {
      const [, , width] = host.querySelector(".eb-map")!.getAttribute("viewBox")!.split(" ").map(Number);
      const dot = host.querySelector(".eb-map .is-entry circle")!;
      return { x: Number(dot.getAttribute("cx")), y: Number(dot.getAttribute("cy")), width: width - 14 };
    };
    await act(async () => button("Turn").click());
    const before = entry();
    await act(async () => button("Mirror").click());
    expect(entry()).toEqual({ x: before.width - before.x, y: before.y, width: before.width });
  });

  it("puts own maps first and has a card for a zone nobody described", async () => {
    await render(card({ area: { id: "G9_new", level: 60 }, notes: [variantFromMap("1", map())!] }));
    expect(host.textContent).toContain("Own map 1");
    expect(host.textContent).not.toContain("No data yet");
    await render(card({ zone: findZone("G1_4"), notes: [variantFromMap("1", map())!] }));
    expect(host.querySelector(".eb-map-head")?.textContent).toContain("Own map 1");
    expect(host.querySelectorAll(".eb-map-choice button")).toHaveLength(4);
  });
});

describe("ZoneRecorder", () => {
  it("draws, saves, edits and deletes a map of the chosen zone", async () => {
    await render(createElement(AppStoreProvider, null, createElement(ZoneRecorder)));
    const button = (text: string) => [...host.querySelectorAll("button")].find((entry) => entry.textContent === text)!;
    const click = (text: string) => act(async () => button(text).click());
    const cell = (column: number, row: number) => act(async () => host.querySelectorAll<HTMLElement>(".eb-zone-grid button")[row * 10 + column].click());
    const stored = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}").zoneNotes;

    expect(button("Save map").disabled).toBe(true);
    await cell(1, 1);
    expect(host.textContent).toContain("still missing");
    await click("Entry");
    await cell(1, 1);
    await click("Boss");
    await cell(8, 5);
    expect(button("Save map").disabled).toBe(false);
    await click("Save map");
    expect(stored().G1_1).toMatchObject([{ id: "1", entry: "NW", exit: "SE" }]);
    expect(host.textContent).toContain("Saved.");

    await click("Edit");
    await click("Waypoint");
    await cell(2, 1);
    await click("Save changes");
    expect(stored().G1_1).toHaveLength(1);
    expect(stored().G1_1[0].map.points).toHaveLength(3);

    await click("Delete");
    expect(stored()).toEqual({});
  });
});
