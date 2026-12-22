// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { SearchTextsPanel } from "@/components/poe2/SearchTexts";
import type { AppState, Build, CustomSearch } from "@/domain/models";
import { I18nProvider } from "@/i18n";
import { createImportedBuild } from "@/services/importer";
import { MAX_CUSTOM_PER_SCOPE } from "@/services/search-texts";
import { AppStoreProvider, reducer, useAppStore } from "@/store/app-store";
import { getSelectedBuild } from "@/store/selectors";

/** P10: the form for the player's own texts when a place already holds the most it can. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const XML = readFileSync(path.join(__dirname, "fixtures", "pob2", "sorceress-stormweaver-1_0.xml"), "utf8");
const FULL: CustomSearch[] = Array.from({ length: MAX_CUSTOM_PER_SCOPE }, (_, index) => ({
  id: `g${index}`,
  label: `Global ${index}`,
  text: `global ${index}`,
}));

let root: Root;
let host: HTMLElement;
let current: AppState;

function Harness() {
  const { state } = useAppStore();
  current = state;
  const build = getSelectedBuild(state) as Build;
  return createElement(SearchTextsPanel, { build, progress: state.progressByBuildId[build.id] });
}

async function mount(global: CustomSearch[], own: CustomSearch[]) {
  const build = await createImportedBuild("code", XML);
  const empty = { builds: [], selectedBuildId: null, progressByBuildId: {}, searchTexts: { maxLength: 250, custom: global } };
  let state = reducer(empty as unknown as AppState, { type: "import-build", build });
  for (const entry of own) state = reducer(state, { type: "save-custom-search", scope: build.id, entry });
  window.localStorage.setItem("exile-build-poe.state.v1", JSON.stringify(state));

  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () =>
    root.render(createElement(I18nProvider, null, createElement(AppStoreProvider, null, createElement(Harness)))),
  );
}

const form = () => host.querySelector<HTMLFormElement>(".eb-search-form")!;
const inputs = () => [...form().querySelectorAll("input")];
const alertText = () => form().querySelector('[role="alert"]')?.textContent;
const own = () => current.progressByBuildId[current.selectedBuildId!].customSearches ?? [];

async function set(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}

const submit = () => act(async () => void form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

async function edit(label: string) {
  const row = [...host.querySelectorAll(".eb-search-row")].find((entry) => entry.textContent!.includes(label))!;
  const button = [...row.querySelectorAll("button")].find((entry) => entry.textContent === "Edit")!;
  await act(async () => button.click());
}

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  window.localStorage.clear();
});

describe("saving a text of your own", () => {
  it("keeps a text that is moved to a full place, with the form open and a message", async () => {
    await mount(FULL, [{ id: "b1", label: "Mine", text: "keep me" }]);
    await edit("Mine");
    await set(form().querySelector("select")!, "global");
    await submit();

    expect(own()).toEqual([{ id: "b1", label: "Mine", text: "keep me" }]);
    expect(current.searchTexts.custom).toEqual(FULL);
    expect(inputs().map((input) => input.value)).toEqual(["Mine", "keep me"]);
    expect(alertText()).toContain(String(MAX_CUSTOM_PER_SCOPE));
  });

  it("does not drop a new text over the limit without a word", async () => {
    await mount(FULL, []);
    await set(inputs()[1], "one more");
    await set(form().querySelector("select")!, "global");
    await submit();
    expect(inputs()[1].value).toBe("one more");
    expect(alertText()).toBeTruthy();

    // The other place has room.
    await set(form().querySelector("select")!, "build");
    expect(alertText()).toBeUndefined();
    await submit();
    expect(own().map((entry) => entry.text)).toEqual(["one more"]);
    expect(inputs()[1].value).toBe("");
  });

  it("still changes a text in a full place, and moves one where there is room", async () => {
    await mount(FULL, []);
    await edit("Global 7");
    await set(inputs()[1], "changed");
    await submit();
    expect(current.searchTexts.custom[7].text).toBe("changed");

    await edit("Global 7");
    await set(form().querySelector("select")!, "build");
    await submit();
    expect(own().map((entry) => entry.text)).toEqual(["changed"]);
    expect(current.searchTexts.custom).toHaveLength(MAX_CUSTOM_PER_SCOPE - 1);
  });
});
