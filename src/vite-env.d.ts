/// <reference types="vite/client" />

type ShortcutEventName =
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
  /** P9: show the last item check again. */
  | "item-check-again"
  /** P10: copy the next search text of the list (stash and vendors). */
  | "copy-search-text"
  /** P11: show or hide the zone card. */
  | "zone-card";

type ImportSourceType = "link" | "code" | "file";

declare global {
  /** Mirrors electron/client-log.ts. */
  interface LogCharacter {
    name: string;
    className: string;
    level: number;
    isPartyMember: boolean;
  }
  interface ClientLogStatus {
    path?: string;
    isCustomPath: boolean;
    isFound: boolean;
    /** Last level-up first. */
    characters: LogCharacter[];
    area?: { id: string; level: number; name?: string };
    /** P8: allocations since the app started reading, oldest first. */
    passiveEvents: LogPassiveEvent[];
    /** P8: quest reward points per character name. */
    questPoints: Record<string, { passive: number; weaponSet: number }>;
  }
  interface LogPassiveEvent {
    /** Grows with every event, also across app starts. */
    seq: number;
    allocated: boolean;
    /** The node's `sid` in tree.json. */
    id: string;
    name: string;
    character?: string;
  }
  /** Mirrors electron/build-planner.ts. */
  interface NextPlannerFileResult {
    fileName: string;
    status: "written" | "unchanged" | "foreign";
  }
  type HotkeyAction = ShortcutEventName | "toggle-overlay";
  type HotkeyConfig = Record<HotkeyAction, string>;
  /** Mirrors electron/hotkeys.ts: why a hotkey does nothing. */
  interface HotkeyProblem {
    reason: "refused" | "invalid" | "bare" | "reserved" | "duplicate";
    /** Duplicate: the action that has the key. */
    other?: HotkeyAction;
  }
  /** Config plus the actions without a working hotkey. */
  interface HotkeyState {
    config: HotkeyConfig;
    failed: HotkeyAction[];
    problems?: Partial<Record<HotkeyAction, HotkeyProblem>>;
    /** A change that was turned down; the action keeps the hotkey it had. */
    rejected?: HotkeyProblem & { action: HotkeyAction; accelerator: string };
  }
  interface Window {
    desktop?: {
      toggleOverlay: () => Promise<void>;
      resetOverlayPosition: () => Promise<void>;
      /** Shrink the overlay window to the minibar's size, or restore it with null. */
      setOverlayMinimized: (size: { width: number; height: number } | null) => Promise<void>;
      resolvePobSource: (sourceType: ImportSourceType, sourceValue: string) => Promise<string>;
      /**
       * Write `.build` files to the game's Build Planner folder, or save one where the user
       * wants it. Resolves to the file names, or null when the user cancelled.
       */
      exportBuildPlanner: (
        target: "planner" | "file",
        files: Array<{ name: string; content: string }>,
      ) => Promise<string[] | null>;
      /**
       * P8: write `<Build> - Next.build` into the Build Planner folder. Replaces only a "Next"
       * file of this app; any other file of that name is left alone and reported as "foreign".
       */
      writeNextPlannerFile: (content: string) => Promise<NextPlannerFileResult>;
      /** P8: delete the "Next" file of a build, never a file this app did not write. */
      removeNextPlannerFile: (buildName: string) => Promise<{
        fileName: string;
        status: "removed" | "missing" | "foreign";
      }>;
      getClientLog: () => Promise<ClientLogStatus>;
      /** Asks for the file; resolves to the unchanged status when the user cancelled. */
      chooseClientLog: () => Promise<ClientLogStatus>;
      /** Drops the chosen file and looks in the known folders again. */
      findClientLog: () => Promise<ClientLogStatus>;
      onClientLog: (handler: (status: ClientLogStatus) => void) => () => void;
      setLocale: (locale: string) => Promise<void>;
      /** Puts text on the clipboard; works while the game has the focus. Never reads it. */
      writeClipboardText: (text: string) => Promise<void>;
      /** P9: switch the clipboard watcher of the item check on or off; resolves to whether it runs. */
      setItemCheckWatch: (enabled: boolean) => Promise<boolean>;
      /** P9: item texts the player copied in the game. Main window only; never keep the text. */
      onItemText: (handler: (text: string) => void) => () => void;
      /** P9: open the popup with `{ result, blink, settings }` (see `ItemCheckBridge`). */
      showItemCheck: (payload: unknown) => Promise<void>;
      /** P9, popup window: the result to show. */
      onItemCheckResult: (handler: (result: unknown, blink: boolean) => void) => () => void;
      /** P9, popup window: listening now; a result that arrived before is sent. */
      itemCheckReady: () => Promise<void>;
      /** P9, popup window: report the height of the content; the main process then places the window. */
      resizeItemCheck: (size: { height: number }) => Promise<void>;
      closeItemCheck: () => Promise<void>;
      /** `opened`: the shortcut has just shown the hidden overlay. */
      onShortcut: (handler: (name: ShortcutEventName, opened: boolean) => void) => () => void;
      updaterCheck: () => Promise<boolean>;
      updaterDownload: () => Promise<unknown>;
      updaterInstall: () => Promise<void>;
      updaterGetVersion: () => Promise<string>;
      onUpdateAvailable: (handler: (version: string) => void) => () => void;
      onDownloadProgress: (handler: (percent: number) => void) => () => void;
      onUpdateDownloaded: (handler: () => void) => () => void;
      onUpToDate: (handler: () => void) => () => void;
      onUpdateError: (handler: (msg: string) => void) => () => void;
      getHotkeys: () => Promise<HotkeyState>;
      setHotkey: (action: HotkeyAction, accelerator: string) => Promise<HotkeyState>;
      resetHotkeys: () => Promise<HotkeyState>;
      /** Lets go of the app's hotkeys while one is recorded, so that their keys reach the window. */
      recordHotkey: (recording: boolean) => Promise<void>;
      onHotkeys: (handler: (state: HotkeyState) => void) => () => void;
    };
  }
}

export {};
