import { useEffect, useSyncExternalStore } from "react";
import type { TranslationKey } from "@/i18n";

/**
 * The hotkey config and the actions without a working hotkey, shared by everything that talks about
 * a hotkey. The main process reports every change to both windows, so no hint disagrees with the
 * Hotkeys menu.
 */
let current: HotkeyState | null = null;
let requested = false;
let subscribed = false;
const listeners = new Set<() => void>();

export function publishHotkeys(state: HotkeyState | null) {
  current = state;
  for (const listener of listeners) listener();
}

export function useHotkeyState(): HotkeyState | null {
  const state = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );

  useEffect(() => {
    // Once per window and for as long as it lives.
    if (!subscribed && window.desktop?.onHotkeys) {
      subscribed = true;
      window.desktop.onHotkeys(publishHotkeys);
    }
    if (current || requested || !window.desktop?.getHotkeys) return;
    requested = true;
    window.desktop
      .getHotkeys()
      .then((next) => {
        if (!current) publishHotkeys(next);
      })
      .catch(() => {})
      .finally(() => {
        requested = false;
      });
  }, [state]);

  return state;
}

/** Every action, in the order of the Hotkeys menu. */
export const HOTKEY_ACTIONS: Array<{ action: HotkeyAction; labelKey: TranslationKey }> = [
  { action: "toggle-overlay", labelKey: "settings.hotkeyOverlay" },
  { action: "mark-objective", labelKey: "settings.hotkeyMark" },
  { action: "adjust-level", labelKey: "settings.hotkeyLevel" },
  { action: "next-tab", labelKey: "settings.hotkeyNextTab" },
  { action: "prev-tab", labelKey: "settings.hotkeyPrevTab" },
  { action: "toggle-pin", labelKey: "settings.hotkeyPin" },
  { action: "next-passive", labelKey: "settings.hotkeyNextPassive" },
  { action: "passive-step-forward", labelKey: "settings.hotkeyPassiveForward" },
  { action: "passive-step-back", labelKey: "settings.hotkeyPassiveBack" },
  { action: "copy-passive-search", labelKey: "settings.hotkeyPassiveSearch" },
  { action: "item-check-again", labelKey: "settings.hotkeyItemCheckAgain" },
  { action: "copy-search-text", labelKey: "settings.hotkeyCopySearchText" },
  { action: "zone-card", labelKey: "settings.hotkeyZoneCard" },
];

export type HotkeyStatus =
  | { status: "unset" }
  | { status: "bound"; key: string }
  | ({ status: "failed"; key: string } & Partial<HotkeyProblem>);

/** "Ctrl + Shift + J" for display. */
export function displayAccelerator(accelerator: string) {
  return accelerator.replace(/CommandOrControl/g, "Ctrl").replace(/Super/g, "Win").replace(/\+/g, " + ");
}

export function hotkeyStatus(state: HotkeyState, action: HotkeyAction): HotkeyStatus {
  const accelerator = state.config[action];
  if (!accelerator) return { status: "unset" };
  const key = displayAccelerator(accelerator);
  return state.failed.includes(action) ? { status: "failed", key, ...state.problems?.[action] } : { status: "bound", key };
}

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

const labelOf = (t: Translate, action?: HotkeyAction) => {
  const entry = HOTKEY_ACTIONS.find((candidate) => candidate.action === action);
  return entry ? t(entry.labelKey) : "";
};

/** Why a hotkey does nothing, as a sentence. */
export function describeHotkeyProblem(t: Translate, key: string, { reason, other }: Partial<HotkeyProblem>) {
  return t(`hotkeyProblem.${reason ?? "refused"}`, { key, other: labelOf(t, other) });
}

/** Why a change was turned down, and that the old hotkey stays. */
export function describeHotkeyRejection(t: Translate, rejected: NonNullable<HotkeyState["rejected"]>) {
  const key = displayAccelerator(rejected.accelerator);
  return `${describeHotkeyProblem(t, key, rejected)} ${t("hotkeyProblem.kept", { action: labelOf(t, rejected.action) })}`;
}

const NAMED_KEYS: Record<string, string> = {
  ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
  " ": "Space", Enter: "Return", "+": "Plus",
};

/**
 * Letters, digits, the number pad and punctuation by key code, which is the key Electron binds. `key` is the character of the
 * layout: on a German keyboard Shift+2 is `"`, and Electron would bind that to another key.
 */
const KEY_CODES: Record<number, string> = {
  186: ";", 187: "=", 188: ",", 189: "-", 190: ".", 191: "/", 192: "`", 219: "[", 220: "\\", 221: "]", 222: "'",
  106: "nummult", 107: "numadd", 109: "numsub", 110: "numdec", 111: "numdiv",
  // The key beside the left Shift on European keyboards. Electron cannot bind it, so main turns it down.
  226: "<>",
};

type KeyPress = Pick<KeyboardEvent, "key" | "keyCode" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">;

/** The pressed combination in Electron's spelling; null while only modifiers are down. */
export function acceleratorFromKey(event: KeyPress, isMac = /^Mac/.test(navigator.platform)): string | null {
  if (["Control", "Shift", "Alt", "AltGraph", "Meta"].includes(event.key)) return null;

  const { keyCode } = event;
  const isLetterOrDigit = (keyCode >= 48 && keyCode <= 57) || (keyCode >= 65 && keyCode <= 90);
  const character = isLetterOrDigit ? String.fromCharCode(keyCode) : undefined;
  const numpadDigit = keyCode >= 96 && keyCode <= 105 ? `num${keyCode - 96}` : undefined;
  const key =
    character ?? numpadDigit ?? KEY_CODES[keyCode] ?? NAMED_KEYS[event.key] ?? (event.key.length === 1 ? event.key.toUpperCase() : event.key);

  return [
    (event.ctrlKey || (isMac && event.metaKey)) && "CommandOrControl",
    // The Windows key is a modifier of its own; only on a Mac does Cmd stand in for Ctrl.
    event.metaKey && !isMac && "Super",
    event.shiftKey && "Shift",
    event.altKey && "Alt",
    key,
  ]
    .filter(Boolean)
    .join("+");
}
