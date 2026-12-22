/**
 * The rules for global hotkeys, free of Electron: the actions and their defaults, which keys the app
 * never takes, and what happens when two actions want the same one. `main.ts` does the binding.
 */

export type ShortcutName =
  | "next-tab"
  | "prev-tab"
  | "mark-objective"
  | "toggle-pin"
  | "adjust-level"
  /** P8: show or hide the card of the next passive. */
  | "next-passive"
  | "passive-step-forward"
  | "passive-step-back"
  /** P8: copy a search text for the next passive; the player pastes it into the game. */
  | "copy-passive-search"
  /** P10: copy the next search text of the list (stash and vendors); the player pastes it into the game. */
  | "copy-search-text"
  /** P11: show or hide the card of the current zone. */
  | "zone-card"
  /** P9: show the last item check again (copying the same item twice changes nothing on the clipboard). */
  | "item-check-again";

export type HotkeyAction = ShortcutName | "toggle-overlay";

export type HotkeyConfig = Record<HotkeyAction, string>;

/**
 * Why a hotkey does nothing: `refused` by the OS (another program holds it), `invalid` as a key
 * combination, `bare` without the modifier the key needs, `reserved` for the game, or a `duplicate`
 * of the hotkey of `other`.
 */
export interface HotkeyProblem {
  reason: "refused" | "invalid" | "bare" | "reserved" | "duplicate";
  other?: HotkeyAction;
}

/** A change that was not made; the action keeps the hotkey it had. */
export interface HotkeyRejection {
  action: HotkeyAction;
  accelerator: string;
  reason: "invalid" | "bare" | "reserved" | "duplicate";
  other?: HotkeyAction;
}

export interface HotkeyState {
  config: HotkeyConfig;
  /** The actions without a working hotkey; `problems` has the reason of each. */
  failed: HotkeyAction[];
  problems: Partial<Record<HotkeyAction, HotkeyProblem>>;
  /** Only in the answer to a change that was turned down. */
  rejected?: HotkeyRejection;
}

export const DEFAULT_HOTKEYS: HotkeyConfig = {
  "toggle-overlay": "CommandOrControl+Shift+O",
  "next-tab": "CommandOrControl+Shift+]",
  "prev-tab": "CommandOrControl+Shift+[",
  "mark-objective": "CommandOrControl+Shift+M",
  "toggle-pin": "CommandOrControl+Shift+P",
  "adjust-level": "CommandOrControl+Shift+L",
  "next-passive": "CommandOrControl+Shift+N",
  "passive-step-forward": "CommandOrControl+Shift+.",
  "passive-step-back": "CommandOrControl+Shift+,",
  "copy-passive-search": "CommandOrControl+Shift+K",
  "item-check-again": "CommandOrControl+Shift+U",
  // Not the spec's Ctrl+Shift+F (editors and browsers use it; it sits next to the game's Ctrl+F). J is unused so far.
  "copy-search-text": "CommandOrControl+Shift+J",
  // P11: the spec suggests Z. Taken so far: N, K, ., ,, U, J, [, ], P, O, M, L. Z is free as far as known.
  "zone-card": "CommandOrControl+Shift+Z",
};

const ACTIONS = Object.keys(DEFAULT_HOTKEYS) as HotkeyAction[];

const MODIFIERS: Record<string, string> = {
  commandorcontrol: "ctrl",
  cmdorctrl: "ctrl",
  control: "ctrl",
  ctrl: "ctrl",
  command: "ctrl",
  cmd: "ctrl",
  shift: "shift",
  alt: "alt",
  option: "alt",
  altgr: "altgr",
  super: "super",
  meta: "super",
};

const KEY_ALIASES: Record<string, string> = { enter: "return", esc: "escape" };

/** Electron binds these characters as Shift plus the key they sit on (US names of the keys). */
const SHIFTED: Record<string, string> = {
  "~": "`", "!": "1", "@": "2", "#": "3", $: "4", "%": "5", "^": "6", "&": "7", "*": "8", "(": "9", ")": "0",
  _: "-", plus: "=", "{": "[", "}": "]", "|": "\\", ":": ";", '"': "'", "<": ",", ">": ".", "?": "/",
};

/**
 * One spelling per key combination, so that `Ctrl+Shift+]`, `CommandOrControl+Shift+}` and
 * `shift+control+]` compare as equal. Null when it is not one key with modifiers.
 */
export function canonicalAccelerator(accelerator: string): string | null {
  const modifiers = new Set<string>();
  const keys: string[] = [];

  for (const part of accelerator.split("+")) {
    const token = part.trim().toLowerCase();
    if (!token) continue;
    if (Object.hasOwn(MODIFIERS, token)) modifiers.add(MODIFIERS[token]);
    else keys.push(Object.hasOwn(KEY_ALIASES, token) ? KEY_ALIASES[token] : token);
  }

  if (keys.length !== 1) return null;
  let [key] = keys;
  if (Object.hasOwn(SHIFTED, key)) {
    key = SHIFTED[key];
    modifiers.add("shift");
  }
  return [...[...modifiers].sort(), key].join("+");
}

/** The keys Electron can bind, in the spelling of `canonicalAccelerator`. */
const KEYS = new Set([
  ..."abcdefghijklmnopqrstuvwxyz0123456789`-=[]\\;',./",
  ...Array.from({ length: 24 }, (_, index) => `f${index + 1}`),
  ...Array.from({ length: 10 }, (_, index) => `num${index}`),
  "numdec", "numadd", "numsub", "nummult", "numdiv",
  "space", "tab", "capslock", "numlock", "scrolllock", "backspace", "delete", "insert", "return", "escape",
  "up", "down", "left", "right", "home", "end", "pageup", "pagedown", "printscreen",
  "volumeup", "volumedown", "volumemute", "medianexttrack", "mediaprevioustrack", "mediastop", "mediaplaypause",
]);

/**
 * Electron skips words it does not know and binds the rest: `Nonsense+X` would take the bare X away
 * from the game. So the app checks the combination itself.
 */
export function isBindableAccelerator(accelerator: string) {
  const canonical = canonicalAccelerator(accelerator);
  return canonical !== null && KEYS.has(canonical.split("+").at(-1)!);
}

/** The keys that type and steer nothing, so taking them from the game and other programs does no harm. */
const SAFE_ALONE = /^(f\d+|volume\w+|media\w+)$/;

/**
 * A global hotkey takes its key from every program, so a bare A or Enter could no longer be typed
 * anywhere. Shift alone still types. AltGr does not count either: Electron drops it and would bind the bare key.
 */
export function needsModifier(accelerator: string) {
  const parts = canonicalAccelerator(accelerator)?.split("+");
  if (!parts) return false;
  return !SAFE_ALONE.test(parts.at(-1)!) && !["ctrl", "alt", "super"].some((modifier) => parts.includes(modifier));
}

/** The game's own copy, search and paste. The item check and the search texts depend on them. */
const RESERVED = new Set(["ctrl+c", "ctrl+f", "ctrl+v"]);

export function isReservedAccelerator(accelerator: string) {
  const canonical = canonicalAccelerator(accelerator);
  return canonical !== null && RESERVED.has(canonical);
}

/** What `hotkeys.json` says about the actions this version knows; anything else is dropped. */
export function parseSavedHotkeys(data: unknown): Partial<HotkeyConfig> {
  const saved: Partial<HotkeyConfig> = {};
  if (!data || typeof data !== "object") return saved;
  for (const action of ACTIONS) {
    const accelerator = (data as Record<string, unknown>)[action];
    if (typeof accelerator === "string") saved[action] = accelerator;
  }
  return saved;
}

export interface HotkeyPlan {
  config: HotkeyConfig;
  /** What to bind. Impossible, bare and reserved keys and the second use of a key are not in here. */
  bind: Array<[HotkeyAction, string]>;
  problems: HotkeyState["problems"];
}

/**
 * Decides what to bind. The config keeps every key as it is, so nothing gets lost unnoticed: an
 * action whose key cannot be used stays listed with its problem. When two actions share a key, one
 * from the file goes before a default, because a new version may bring a default the player already uses.
 */
export function planHotkeys(saved: Partial<HotkeyConfig>): HotkeyPlan {
  const config = { ...DEFAULT_HOTKEYS, ...saved };
  const order = [...ACTIONS.filter((action) => action in saved), ...ACTIONS.filter((action) => !(action in saved))];
  const owners = new Map<string, HotkeyAction>();
  const plan: HotkeyPlan = { config, bind: [], problems: {} };

  for (const action of order) {
    const accelerator = config[action];
    if (!accelerator) continue;

    const canonical = canonicalAccelerator(accelerator);
    const owner = canonical === null ? undefined : owners.get(canonical);

    if (!isBindableAccelerator(accelerator)) plan.problems[action] = { reason: "invalid" };
    else if (needsModifier(accelerator)) plan.problems[action] = { reason: "bare" };
    else if (isReservedAccelerator(accelerator)) plan.problems[action] = { reason: "reserved" };
    else if (owner) plan.problems[action] = { reason: "duplicate", other: owner };
    else {
      if (canonical !== null) owners.set(canonical, action);
      plan.bind.push([action, accelerator]);
    }
  }

  return plan;
}

/**
 * The player's change to one hotkey. A key that cannot be bound, one that needs a modifier, one the
 * game needs, or one another action has, is turned down and everything stays as it was.
 */
export function changeHotkey(
  saved: Partial<HotkeyConfig>,
  action: HotkeyAction,
  accelerator: string,
): { saved: Partial<HotkeyConfig> } | { rejected: HotkeyRejection } {
  if (!ACTIONS.includes(action) || typeof accelerator !== "string") throw new Error("Unknown hotkey");
  if (accelerator && !isBindableAccelerator(accelerator)) return { rejected: { action, accelerator, reason: "invalid" } };
  if (needsModifier(accelerator)) return { rejected: { action, accelerator, reason: "bare" } };
  if (isReservedAccelerator(accelerator)) return { rejected: { action, accelerator, reason: "reserved" } };

  const config = { ...DEFAULT_HOTKEYS, ...saved };
  const canonical = canonicalAccelerator(accelerator);
  const other =
    canonical !== null &&
    ACTIONS.find((candidate) => candidate !== action && canonicalAccelerator(config[candidate]) === canonical);
  if (other) return { rejected: { action, accelerator, reason: "duplicate", other } };

  return { saved: { ...saved, [action]: accelerator } };
}

/**
 * Binds the plan with `register`, which follows Electron's `globalShortcut.register`: false means
 * another program holds the key, a throw means it is no valid combination.
 */
export function bindHotkeys(
  saved: Partial<HotkeyConfig>,
  register: (accelerator: string, action: HotkeyAction) => boolean,
): HotkeyState {
  const { config, bind, problems } = planHotkeys(saved);

  for (const [action, accelerator] of bind) {
    try {
      if (!register(accelerator, action)) problems[action] = { reason: "refused" };
    } catch {
      problems[action] = { reason: "invalid" };
    }
  }

  return { config, failed: ACTIONS.filter((action) => problems[action]), problems };
}
