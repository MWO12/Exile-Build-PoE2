import { contextBridge, ipcRenderer } from "electron";
import type { NextFileResult, RemoveNextResult } from "./build-planner";
import type { ClientLogStatus } from "./client-log";

type ShortcutName =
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
  | "zone-card"
  /** P9: show the last item check again. */
  | "item-check-again";

type HotkeyAction = ShortcutName | "toggle-overlay";
type HotkeyConfig = Record<HotkeyAction, string>;

/** Mirrors the main process: config plus the actions the OS refused to bind. */
interface HotkeyState {
  config: HotkeyConfig;
  failed: HotkeyAction[];
}

type ImportSourceType = "link" | "code" | "file";

contextBridge.exposeInMainWorld("desktop", {
  toggleOverlay: () => ipcRenderer.invoke("app:toggle-overlay"),
  resetOverlayPosition: () => ipcRenderer.invoke("overlay:reset-position"),
  setOverlayMinimized: (size: { width: number; height: number } | null) =>
    ipcRenderer.invoke("overlay:set-minimized", size),
  resolvePobSource: (sourceType: ImportSourceType, sourceValue: string) =>
    ipcRenderer.invoke("pob:resolve-source", sourceType, sourceValue),
  exportBuildPlanner: (target: "planner" | "file", files: Array<{ name: string; content: string }>) =>
    ipcRenderer.invoke("buildplanner:export", target, files) as Promise<string[] | null>,
  writeNextPlannerFile: (content: string) =>
    ipcRenderer.invoke("buildplanner:write-next", content) as Promise<NextFileResult>,
  removeNextPlannerFile: (buildName: string) =>
    ipcRenderer.invoke("buildplanner:remove-next", buildName) as Promise<RemoveNextResult>,
  getClientLog: () => ipcRenderer.invoke("clientlog:get") as Promise<ClientLogStatus>,
  chooseClientLog: () => ipcRenderer.invoke("clientlog:choose") as Promise<ClientLogStatus>,
  findClientLog: () => ipcRenderer.invoke("clientlog:find") as Promise<ClientLogStatus>,
  onClientLog: (handler: (status: ClientLogStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: ClientLogStatus) => handler(status);
    ipcRenderer.on("clientlog:changed", listener);
    return () => { ipcRenderer.removeListener("clientlog:changed", listener); };
  },
  setLocale: (locale: string) => ipcRenderer.invoke("app:set-locale", locale),
  writeClipboardText: (text: string) => ipcRenderer.invoke("clipboard:write-text", text) as Promise<void>,
  // P9: item check. Item texts reach the main window only; the popup gets the result.
  setItemCheckWatch: (enabled: boolean) => ipcRenderer.invoke("itemcheck:watch", enabled) as Promise<boolean>,
  onItemText: (handler: (text: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, text: string) => handler(text);
    ipcRenderer.on("itemcheck:text", listener);
    return () => { ipcRenderer.removeListener("itemcheck:text", listener); };
  },
  showItemCheck: (payload: unknown) => ipcRenderer.invoke("itemcheck:show", payload) as Promise<void>,
  onItemCheckResult: (handler: (result: unknown, blink: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, result: unknown, blink: boolean) => handler(result, blink);
    ipcRenderer.on("itemcheck:result", listener);
    return () => { ipcRenderer.removeListener("itemcheck:result", listener); };
  },
  itemCheckReady: () => ipcRenderer.invoke("itemcheck:ready") as Promise<void>,
  resizeItemCheck: (size: { height: number }) => ipcRenderer.invoke("itemcheck:resize", size) as Promise<void>,
  closeItemCheck: () => ipcRenderer.invoke("itemcheck:close") as Promise<void>,
  onShortcut: (handler: (name: ShortcutName, opened: boolean) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, name: ShortcutName, opened?: boolean) => {
      handler(name, opened === true);
    };

    ipcRenderer.on("shortcut", listener);

    return () => {
      ipcRenderer.removeListener("shortcut", listener);
    };
  },

  // Auto-updater
  updaterCheck: () => ipcRenderer.invoke("updater:check"),
  updaterDownload: () => ipcRenderer.invoke("updater:download"),
  updaterInstall: () => ipcRenderer.invoke("updater:install"),
  updaterGetVersion: () => ipcRenderer.invoke("updater:get-version") as Promise<string>,
  onUpdateAvailable: (handler: (version: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, version: string) => handler(version);
    ipcRenderer.on("updater:update-available", listener);
    return () => { ipcRenderer.removeListener("updater:update-available", listener); };
  },
  onDownloadProgress: (handler: (percent: number) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, percent: number) => handler(percent);
    ipcRenderer.on("updater:download-progress", listener);
    return () => { ipcRenderer.removeListener("updater:download-progress", listener); };
  },
  onUpdateDownloaded: (handler: () => void) => {
    const listener = () => handler();
    ipcRenderer.on("updater:update-downloaded", listener);
    return () => { ipcRenderer.removeListener("updater:update-downloaded", listener); };
  },
  onUpToDate: (handler: () => void) => {
    const listener = () => handler();
    ipcRenderer.on("updater:up-to-date", listener);
    return () => { ipcRenderer.removeListener("updater:up-to-date", listener); };
  },
  onUpdateError: (handler: (msg: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, msg: string) => handler(msg);
    ipcRenderer.on("updater:error", listener);
    return () => { ipcRenderer.removeListener("updater:error", listener); };
  },

  // Hotkeys
  getHotkeys: () => ipcRenderer.invoke("hotkeys:get") as Promise<HotkeyState>,
  setHotkey: (action: HotkeyAction, accelerator: string) =>
    ipcRenderer.invoke("hotkeys:set", action, accelerator) as Promise<HotkeyState>,
  resetHotkeys: () => ipcRenderer.invoke("hotkeys:reset") as Promise<HotkeyState>,
});
