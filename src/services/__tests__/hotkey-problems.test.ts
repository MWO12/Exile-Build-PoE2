// @vitest-environment jsdom
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HotkeyBanner, HotkeyNote } from "@/components/poe2/HotkeyNotes";
import { canonicalAccelerator, DEFAULT_HOTKEYS, isBindableAccelerator } from "../../../electron/hotkeys";
import { acceleratorFromKey, describeHotkeyRejection, HOTKEY_ACTIONS, publishHotkeys } from "@/services/hotkey-state";
import { I18nProvider, t } from "@/i18n";
import de from "@/i18n/locales/de";
import en from "@/i18n/locales/en";

/** P12: a hotkey that does nothing is named wherever the app talks about it. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const press = (key: string, keyCode: number, modifiers: Partial<KeyboardEvent> = {}) =>
  acceleratorFromKey({ key, keyCode, ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, ...modifiers });

describe("acceleratorFromKey", () => {
  it("records the Windows key as itself, and Cmd as Ctrl on a Mac", () => {
    const press = { key: "k", keyCode: 75, ctrlKey: false, shiftKey: false, altKey: false, metaKey: true };
    expect(acceleratorFromKey(press, false)).toBe("Super+K");
    expect(acceleratorFromKey(press, true)).toBe("CommandOrControl+K");
  });

  it("spells letters, named keys and modifiers as Electron does", () => {
    expect(press("Y", 89)).toBe("CommandOrControl+Shift+Y");
    expect(press("ArrowUp", 38, { shiftKey: false, altKey: true })).toBe("CommandOrControl+Alt+Up");
    expect(press("F5", 116, { ctrlKey: false, shiftKey: false })).toBe("F5");
    expect(press("Shift", 16)).toBeNull();
  });

  it("takes the key, not the character of a German layout", () => {
    expect(press('"', 50)).toBe("CommandOrControl+Shift+2");
    expect(press("/", 55)).toBe("CommandOrControl+Shift+7");
    // The key of the default "Passive point taken" gives ":" with Shift there.
    expect(press(":", 190)).toBe(DEFAULT_HOTKEYS["passive-step-forward"]);
    expect(press("Ü", 186)).toBe("CommandOrControl+Shift+;");
  });

  it("keeps the number pad apart from the digits above the letters", () => {
    expect(press("5", 101)).toBe("CommandOrControl+Shift+num5");
    expect(press("+", 107)).toBe("CommandOrControl+Shift+numadd");
    for (let keyCode = 96; keyCode <= 111; keyCode += 1) {
      if (keyCode !== 108) expect(isBindableAccelerator(press("x", keyCode)!), String(keyCode)).toBe(true);
    }
  });

  it("takes letters by key on other alphabets, and gives the key beside Shift so that main can turn it down", () => {
    expect(press("Й", 81)).toBe("CommandOrControl+Shift+Q");
    expect(isBindableAccelerator(press("<", 226, { shiftKey: false })!)).toBe(false);
    expect(isBindableAccelerator(press(">", 226)!)).toBe(false);
  });

  it("gives combinations the main process recognises as reserved", () => {
    expect(canonicalAccelerator(press("c", 67, { shiftKey: false })!)).toBe("ctrl+c");
  });
});

describe("texts", () => {
  it("exist in English and German", () => {
    const keys = Object.keys(en).filter((key) => key.startsWith("hotkeyProblem."));
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(de).toHaveProperty([key]);
  });

  it("the menu lists every action once", () => {
    expect(HOTKEY_ACTIONS.map(({ action }) => action).sort()).toEqual(Object.keys(DEFAULT_HOTKEYS).sort());
  });

  it("a turned down change names the key, the reason and what stays", () => {
    const rejected = { action: "zone-card", accelerator: "CommandOrControl+Shift+N", reason: "duplicate", other: "next-passive" } as const;
    expect(describeHotkeyRejection(t, rejected)).toBe(
      'Ctrl + Shift + N is already the hotkey for "Next passive card". The hotkey for "Zone card" was not changed.',
    );
    expect(describeHotkeyRejection(t, { action: "zone-card", accelerator: "CommandOrControl+C", reason: "reserved" })).toContain(
      "Ctrl + C is never taken",
    );
    expect(describeHotkeyRejection(t, { action: "zone-card", accelerator: "A", reason: "bare" })).toBe(
      'A needs Ctrl, Alt or Win as well: otherwise the key would stop working in the game and in every other program. The hotkey for "Zone card" was not changed.',
    );
  });
});

describe("hints", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const render = (element: Parameters<typeof root.render>[0]) =>
    act(async () => root.render(createElement(I18nProvider, null, element)));
  const publish = (state: HotkeyState | null) => act(async () => publishHotkeys(state));

  afterEach(async () => {
    await render(null);
    await publish(null);
  });

  it("a note names the working hotkey, else the reason", async () => {
    await render(createElement(HotkeyNote, { action: "item-check-again", bound: "itemCheck.again" }));
    await publish({ config: DEFAULT_HOTKEYS, failed: [] });
    expect(host.textContent).toContain("Ctrl + Shift + U shows the last check again");

    await publish({ config: DEFAULT_HOTKEYS, failed: ["item-check-again"], problems: { "item-check-again": { reason: "refused" } } });
    expect(host.querySelector(".is-warning")?.textContent).toContain("another program already holds it");

    await publish({
      config: DEFAULT_HOTKEYS,
      failed: ["item-check-again"],
      problems: { "item-check-again": { reason: "duplicate", other: "zone-card" } },
    });
    expect(host.querySelector(".is-warning")?.textContent).toContain('already the hotkey for "Zone card"');
  });

  it("the banner names every hotkey without effect, opens the menu, and can be hidden until something changes", async () => {
    const onOpenMenu = vi.fn();
    await render(createElement(HotkeyBanner, { onOpenMenu }));
    await publish({ config: DEFAULT_HOTKEYS, failed: [] });
    expect(host.textContent).toBe("");

    await publish({ config: DEFAULT_HOTKEYS, failed: ["toggle-overlay", "copy-search-text"] });
    expect(host.textContent).toContain("Open overlay (Ctrl + Shift + O), Copy next search text (Ctrl + Shift + J)");

    const [open, hide] = host.querySelectorAll("button");
    await act(async () => open.click());
    expect(onOpenMenu).toHaveBeenCalledOnce();
    await act(async () => hide.click());
    expect(host.textContent).toBe("");

    await publish({ config: DEFAULT_HOTKEYS, failed: ["toggle-overlay"] });
    expect(host.textContent).toContain("Open overlay");
  });
});
