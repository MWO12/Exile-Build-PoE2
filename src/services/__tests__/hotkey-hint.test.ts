// @vitest-environment jsdom
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { HotkeyHint } from "@/components/poe2/SearchTexts";
import { hotkeyStatus, publishHotkeys } from "@/services/hotkey-state";
import { I18nProvider } from "@/i18n";

/** P10: the hint in the gear tab says the same as the Hotkeys menu about the search hotkey. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = { "copy-search-text": "CommandOrControl+Shift+J" } as HotkeyState["config"];

describe("hotkeyStatus", () => {
  it("tells bound, refused and unset apart", () => {
    expect(hotkeyStatus({ config, failed: [] }, "copy-search-text")).toEqual({ status: "bound", key: "Ctrl + Shift + J" });
    expect(hotkeyStatus({ config, failed: ["copy-search-text"] }, "copy-search-text")).toEqual({
      status: "failed",
      key: "Ctrl + Shift + J",
    });
    expect(hotkeyStatus({ config: { ...config, "copy-search-text": "" }, failed: [] }, "copy-search-text")).toEqual({
      status: "unset",
    });
  });
});

describe("hotkey hint of the search texts", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const render = () => act(async () => root.render(createElement(I18nProvider, null, createElement(HotkeyHint))));

  afterEach(() => act(async () => publishHotkeys(null)));

  it("says the hotkey is not bound when the OS refused it, and follows later changes", async () => {
    await render();
    await act(async () => publishHotkeys({ config, failed: ["copy-search-text"] }));
    expect(host.textContent).toContain("Ctrl + Shift + J could not be bound");
    expect(host.querySelector(".is-warning")).not.toBeNull();

    // The Hotkeys menu rebinds it to a key that works.
    await act(async () =>
      publishHotkeys({ config: { ...config, "copy-search-text": "CommandOrControl+Shift+Y" }, failed: [] }),
    );
    expect(host.textContent).toContain("Ctrl + Shift + Y copies the next text");
    expect(host.querySelector(".is-warning")).toBeNull();
  });

  it("names the hotkey when it is bound", async () => {
    await render();
    await act(async () => publishHotkeys({ config, failed: [] }));
    expect(host.textContent).toContain("Ctrl + Shift + J copies the next text");
  });
});
