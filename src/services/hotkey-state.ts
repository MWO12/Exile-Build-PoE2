import { useEffect, useSyncExternalStore } from "react";

/**
 * The hotkey config and the actions the OS refused to bind, shared by everything that talks about a
 * hotkey. The Hotkeys menu publishes every change it makes, so a hint elsewhere (the search texts in
 * the gear tab) never disagrees with it.
 */
let current: HotkeyState | null = null;
let requested = false;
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

export type HotkeyStatus = { status: "unset" } | { status: "failed" | "bound"; key: string };

/** "Ctrl + Shift + J" for display. */
export function displayAccelerator(accelerator: string) {
  return accelerator.replace(/CommandOrControl/g, "Ctrl").replace(/\+/g, " + ");
}

export function hotkeyStatus(state: HotkeyState, action: HotkeyAction): HotkeyStatus {
  const accelerator = state.config[action];
  if (!accelerator) return { status: "unset" };
  return { status: state.failed.includes(action) ? "failed" : "bound", key: displayAccelerator(accelerator) };
}
