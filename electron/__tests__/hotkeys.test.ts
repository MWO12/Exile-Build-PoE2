import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  bindHotkeys,
  canonicalAccelerator,
  changeHotkey,
  DEFAULT_HOTKEYS,
  type HotkeyAction,
  isBindableAccelerator,
  isReservedAccelerator,
  needsModifier,
  parseSavedHotkeys,
  planHotkeys,
} from "../hotkeys";

/** P12: keys the app never takes, two actions with one key, and what is reported for each. */

const boundActions = (saved: Parameters<typeof planHotkeys>[0]) => planHotkeys(saved).bind.map(([action]) => action);

describe("canonicalAccelerator", () => {
  it("gives one spelling per key combination", () => {
    for (const same of ["CommandOrControl+Shift+]", "shift+ctrl+]", "Control+Shift+}", "CmdOrCtrl+}"]) {
      expect(canonicalAccelerator(same), same).toBe("ctrl+shift+]");
    }
    expect(canonicalAccelerator("Ctrl+Plus")).toBe(canonicalAccelerator("Ctrl+Shift+="));
    expect(canonicalAccelerator("Alt+Enter")).toBe(canonicalAccelerator("Alt+Return"));
  });

  it("keeps different combinations apart and knows what is none", () => {
    expect(canonicalAccelerator("Ctrl+C")).not.toBe(canonicalAccelerator("Ctrl+Shift+C"));
    expect(canonicalAccelerator("Ctrl+C")).not.toBe(canonicalAccelerator("Alt+C"));
    for (const none of ["", "Ctrl+Shift", "Ctrl+A+B"]) expect(canonicalAccelerator(none), none).toBeNull();
  });
});

describe("reserved keys", () => {
  it("are Ctrl+C, Ctrl+F and Ctrl+V in every spelling, and nothing else", () => {
    for (const key of ["C", "F", "V"]) {
      for (const modifier of ["CommandOrControl", "CmdOrCtrl", "Ctrl", "control"]) {
        expect(isReservedAccelerator(`${modifier}+${key}`)).toBe(true);
        expect(isReservedAccelerator(`${modifier}+${key.toLowerCase()}`)).toBe(true);
      }
      expect(isReservedAccelerator(`Ctrl+Shift+${key}`)).toBe(false);
      expect(isReservedAccelerator(`Alt+${key}`)).toBe(false);
    }
    expect(isReservedAccelerator("Ctrl+X")).toBe(false);
  });

  it("are never bound, not even from an existing file, and the file's entry stays visible", () => {
    const register = vi.fn(() => true);
    const state = bindHotkeys(parseSavedHotkeys({ ...DEFAULT_HOTKEYS, "zone-card": "Ctrl+F", "toggle-pin": "CommandOrControl+V" }), register);

    expect(register.mock.calls.some(([accelerator]: unknown[]) => isReservedAccelerator(accelerator as string))).toBe(false);
    expect(state.failed.sort()).toEqual(["toggle-pin", "zone-card"]);
    expect(state.problems).toEqual({ "zone-card": { reason: "reserved" }, "toggle-pin": { reason: "reserved" } });
    expect(state.config["zone-card"]).toBe("Ctrl+F");
  });

  it("are turned down as a change", () => {
    expect(changeHotkey({}, "zone-card", "CommandOrControl+C")).toEqual({
      rejected: { action: "zone-card", accelerator: "CommandOrControl+C", reason: "reserved" },
    });
  });
});

describe("impossible keys", () => {
  it("are told apart from every key Electron can bind", () => {
    for (const key of [...Object.values(DEFAULT_HOTKEYS), "F20", "Ctrl+num5", "Ctrl+PageUp", "Alt+Plus", "Ctrl+\\"]) {
      expect(isBindableAccelerator(key), key).toBe(true);
    }
    for (const key of ["Ctrl", "Ctrl+<>", "Ctrl+Nonsense", "Nonsense+X", "Ctrl+A+B", "F25"]) {
      expect(isBindableAccelerator(key), key).toBe(false);
    }
  });

  it("in the file are reported and never handed to Electron, which would bind the bare X", () => {
    const register = vi.fn(() => true);
    const state = bindHotkeys({ "prev-tab": "Nonsense+Key+X" }, register);

    expect(state.problems).toEqual({ "prev-tab": { reason: "invalid" } });
    expect(register).toHaveBeenCalledTimes(12);
  });

  it("are turned down as a change", () => {
    expect(changeHotkey({}, "zone-card", "Ctrl+<>")).toEqual({
      rejected: { action: "zone-card", accelerator: "Ctrl+<>", reason: "invalid" },
    });
  });
});

describe("keys without Ctrl, Alt or Win", () => {
  const bare = ["A", "Shift+A", "5", "num5", "Return", "Enter", "Space", "Escape", "Up", "Shift+Tab", "Delete", "PrintScreen", "Plus", "AltGr+Q"];

  it("are allowed only when they type and steer nothing", () => {
    for (const key of bare) expect(needsModifier(key), key).toBe(true);
    const fine = ["F1", "F24", "Shift+F5", "VolumeUp", "MediaPlayPause", "Ctrl+A", "Alt+Return", "Super+Z", "Meta+Shift+Z"];
    for (const key of [...fine, ...Object.values(DEFAULT_HOTKEYS)]) expect(needsModifier(key), key).toBe(false);
  });

  it("are turned down as a change, while F keys and none are taken", () => {
    for (const accelerator of bare) {
      expect(changeHotkey({}, "zone-card", accelerator)).toEqual({ rejected: { action: "zone-card", accelerator, reason: "bare" } });
    }
    for (const accelerator of ["F6", ""]) expect(changeHotkey({}, "zone-card", accelerator)).toEqual({ saved: { "zone-card": accelerator } });
  });

  it("in the file are reported, left unbound and stay visible", () => {
    const register = vi.fn((_accelerator: string) => true);
    const state = bindHotkeys(parseSavedHotkeys({ "zone-card": "A", "toggle-pin": "Shift+Return", "next-tab": "F7", "prev-tab": "" }), register);

    expect(state.problems).toEqual({ "zone-card": { reason: "bare" }, "toggle-pin": { reason: "bare" } });
    expect(state.config["zone-card"]).toBe("A");
    const bound = register.mock.calls.map(([accelerator]) => accelerator);
    expect(bound).toContain("F7");
    expect(bound).not.toContain("A");
    expect(bound).not.toContain("Shift+Return");
  });
});

describe("two actions with one key", () => {
  it("turns the change down and names the action that has the key", () => {
    // Also against a default that is not in the file, and in another spelling.
    expect(changeHotkey({}, "zone-card", "Ctrl+Shift+n")).toEqual({
      rejected: { action: "zone-card", accelerator: "Ctrl+Shift+n", reason: "duplicate", other: "next-passive" },
    });
  });

  it("allows the same key again for the same action, a free key, and none", () => {
    expect(changeHotkey({}, "zone-card", DEFAULT_HOTKEYS["zone-card"])).toHaveProperty("saved");
    expect(changeHotkey({ "toggle-pin": "Alt+P" }, "zone-card", "Alt+Z")).toEqual({
      saved: { "toggle-pin": "Alt+P", "zone-card": "Alt+Z" },
    });
    expect(changeHotkey({ "toggle-pin": "" }, "zone-card", "")).toHaveProperty("saved");
  });

  it("reports a double use in an existing file and keeps both entries", () => {
    const saved = { "next-tab": "Alt+1", "zone-card": "Alt+1" };
    const { config, problems } = planHotkeys(saved);

    expect(problems).toEqual({ "zone-card": { reason: "duplicate", other: "next-tab" } });
    expect(boundActions(saved)).toContain("next-tab");
    expect(boundActions(saved)).not.toContain("zone-card");
    expect(config).toMatchObject(saved);
  });

  it("lets the player's own key win over a default that came with an update", () => {
    const { problems } = planHotkeys({ "zone-card": DEFAULT_HOTKEYS["next-tab"] });
    expect(problems).toEqual({ "next-tab": { reason: "duplicate", other: "zone-card" } });
  });
});

describe("bindHotkeys", () => {
  it("binds all defaults without a problem", () => {
    const register = vi.fn(() => true);
    expect(bindHotkeys({}, register)).toEqual({ config: DEFAULT_HOTKEYS, failed: [], problems: {} });
    expect(register).toHaveBeenCalledTimes(13);
  });

  it("tells keys of another program from impossible ones, and binds the rest", () => {
    // The five that another program holds on the owner's PC.
    const taken = ["O", "M", "L", "U", "J"].map((key) => `CommandOrControl+Shift+${key}`);
    const bound: HotkeyAction[] = [];
    const state = bindHotkeys({ "toggle-pin": "Ctrl+Nonsense" }, (accelerator, action) => {
      if (accelerator.includes("Nonsense")) throw new TypeError("conversion failure");
      if (taken.includes(accelerator)) return false;
      bound.push(action);
      return true;
    });

    expect(state.problems["toggle-pin"]).toEqual({ reason: "invalid" });
    expect(state.failed.filter((action) => state.problems[action]?.reason === "refused").sort()).toEqual(
      ["adjust-level", "copy-search-text", "item-check-again", "mark-objective", "toggle-overlay"],
    );
    expect(bound).toHaveLength(7);
  });

  it("ignores what does not belong into the file", () => {
    expect(parseSavedHotkeys({ "zone-card": 5, "toggle-pin": "Alt+P", unknown: "Alt+X" })).toEqual({ "toggle-pin": "Alt+P" });
    expect(parseSavedHotkeys(null)).toEqual({});
    expect(() => changeHotkey({}, "unknown" as HotkeyAction, "Alt+X")).toThrow();
  });
});

it("the README lists every default hotkey", () => {
  const readme = fs.readFileSync(path.resolve(__dirname, "../../README.md"), "utf8");
  const section = readme.split("## Default Hotkeys")[1].split("\n## ")[0];
  const listed = [...section.matchAll(/^\|[^|]+\| `([^`]+)` \|/gm)].map((match) => match[1]);
  expect(listed.sort()).toEqual(Object.values(DEFAULT_HOTKEYS).map((key) => key.replace("CommandOrControl", "Ctrl")).sort());
});
