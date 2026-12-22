// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import type { AppState, Build } from "@/domain/models";
import { createImportedBuild, createInitialProgress } from "@/services/importer";
import { AppStoreProvider, BACKUP_KEYS, loadStoredState, STORAGE_KEY } from "../app-store";

/** Stored builds survive a broken neighbour, a crash and text that cannot be read. */

const XML = readFileSync(
  path.join(__dirname, "..", "..", "services", "__tests__", "fixtures", "pob2", "sorceress-stormweaver-1_0.xml"),
  "utf8",
);

let root: Root;
let container: HTMLElement;
let good: Build;

const stateOf = (...builds: unknown[]) => ({
  builds,
  selectedBuildId: (builds[0] as Build).id,
  progressByBuildId: Object.fromEntries(
    (builds as Build[]).map((build) => [build.id, { ...createInitialProgress(good), buildId: build.id, playerLevel: 42 }]),
  ),
});
const broken = (id = "broken") => ({ ...good, id, name: `Broken ${id}`, pob: { ...good.pob, items: null } });
const store = (value: unknown) => localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY)!) as AppState;
const render = (element: React.ReactNode) => act(async () => root.render(element));
const button = (label: string) =>
  [...container.querySelectorAll("button")].find((entry) => entry.textContent === label)!;
const click = (label: string) => act(async () => button(label).click());

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.clear();
  window.location.hash = "";
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  good = await createImportedBuild("code", XML);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe("loading stored builds", () => {
  it("drops only the broken build, with its progress, and keeps a copy", () => {
    const written = stateOf(broken(), good);
    store({ ...written, builds: [...written.builds, null] });
    const raw = localStorage.getItem(STORAGE_KEY);
    const { state, canPersist } = loadStoredState();

    expect(state.builds.map(({ id }) => id)).toEqual([good.id]);
    expect(state.selectedBuildId).toBe(good.id);
    expect(Object.keys(state.progressByBuildId)).toEqual([good.id]);
    expect(state.progressByBuildId[good.id].playerLevel).toBe(42);
    expect(canPersist).toBe(true);
    expect(localStorage.getItem(BACKUP_KEYS[0])).toBe(raw);
  });

  it("gives a build without usable progress a new one", () => {
    store({ ...stateOf(good), progressByBuildId: { [good.id]: { playerLevel: 7 } } });
    expect(loadStoredState().state.progressByBuildId[good.id]).toMatchObject({ playerLevel: 7, pinnedItemIds: [] });
    store({ ...stateOf(good), progressByBuildId: null });
    expect(loadStoredState().state.progressByBuildId[good.id].buildId).toBe(good.id);
    expect(localStorage.getItem(BACKUP_KEYS[0])).toBeNull();
  });

  it("copies unreadable text before the store writes over it", async () => {
    localStorage.setItem(STORAGE_KEY, "{broken");
    await render(createElement(AppStoreProvider));

    expect(stored().builds).toEqual([]);
    expect(localStorage.getItem(BACKUP_KEYS[0])).toBe("{broken");
  });

  it("never replaces the first copy, and adds later losses once", () => {
    localStorage.setItem(BACKUP_KEYS[0], "older copy");
    store(stateOf(good, broken("second")));
    loadStoredState();
    loadStoredState();

    expect(localStorage.getItem(BACKUP_KEYS[0])).toBe("older copy");
    const later = JSON.parse(localStorage.getItem(BACKUP_KEYS[1])!) as AppState;
    expect(later.builds.map(({ id }) => id)).toEqual(["second"]);
    expect(later.progressByBuildId.second.playerLevel).toBe(42);
    expect(localStorage.getItem(BACKUP_KEYS[2])).toBeNull();
  });

  it("leaves the original alone when no copy can be written", async () => {
    store(stateOf(good, broken()));
    const raw = localStorage.getItem(STORAGE_KEY);
    const write = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (BACKUP_KEYS.includes(key)) throw new DOMException("full", "QuotaExceededError");
      write.call(this, key, value);
    });
    await render(createElement(AppStoreProvider));

    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
  });
});

describe("crash screen", () => {
  const Crash = () => {
    throw new Error("crash");
  };

  it("starts the app with a build that was stored with an object as league", async () => {
    store(stateOf({ ...good, league: {} }));
    await render(createElement(App));

    expect(container.querySelector(".eb-crash")).toBeNull();
    expect(container.querySelector(".eb-shell")).not.toBeNull();
  });

  it("replaces a crashed main window, and deletes a build for good", async () => {
    store(stateOf({ ...good, id: "bad", name: "Bad build" }, good));
    const onReload = vi.fn();
    await render(
      createElement(ErrorBoundary, { windowKind: "main", onReload }, createElement(AppStoreProvider, null, createElement(Crash))),
    );
    expect(container.querySelectorAll("li")).toHaveLength(2);

    await click("Delete build");
    expect(stored().builds).toHaveLength(2);
    await click("Delete");

    expect(onReload).toHaveBeenCalledOnce();
    expect(stored().builds.map(({ id }) => id)).toEqual([good.id]);
    expect(Object.keys(stored().progressByBuildId)).toEqual([good.id]);
    expect(loadStoredState().state.selectedBuildId).toBe(good.id);
  });

  it("shows no list in the other windows, and the overlay recovers with the stored state", async () => {
    await render(createElement(ErrorBoundary, { windowKind: "item-check" }, createElement(Crash)));
    expect(container.innerHTML).toBe("");

    let crash = true;
    const Sometimes = () => {
      if (crash) throw new Error("crash");
      return "works";
    };
    await render(createElement(ErrorBoundary, { key: "overlay", windowKind: "overlay" }, createElement(Sometimes)));
    expect(container.querySelector(".overlay-empty")).not.toBeNull();

    crash = false;
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY, newValue: "{}" }));
    });
    expect(container.textContent).toBe("works");
  });
});
