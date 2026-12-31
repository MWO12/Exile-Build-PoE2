import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { execFile } from "node:child_process";
import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, nativeImage, screen, shell, Tray } from "electron";
import type { Rectangle } from "electron";
import { autoUpdater } from "electron-updater";
import {
  buildPlannerDir,
  parseNextFile,
  parsePlannerFiles,
  removeNextFile,
  toFileStem,
  writeFileWhole,
  writeNextFile,
  writePlannerFiles,
} from "./build-planner";
import { ClientLogWatcher, findClientLog } from "./client-log";
import {
  bindHotkeys,
  changeHotkey,
  DEFAULT_HOTKEYS,
  type HotkeyAction,
  type HotkeyConfig,
  type HotkeyState,
  parseSavedHotkeys,
  type ShortcutName,
} from "./hotkeys";
import { ITEM_POPUP_POSITIONS, ItemClipboardWatcher, type ItemPopupPosition, movedAway, placeItemPopup } from "./item-clipboard";
import { isSupportedLocale, loadLocale, saveLocale, t } from "./i18n";
import { downloadPobText } from "./pob-download";
import { assertPobXml, decodePobCodeToXml, isPobXml, normalizePobLink } from "./pob-source";
import { isExternalHttpUrl, isSamePage, reachableBounds } from "./window-guard";

type ImportSourceType = "link" | "code" | "file";

interface PersistedWindowState {
  mainBounds?: Rectangle;
  overlayBounds?: Rectangle;
}

type PoeAssetStatus =
  | "idle"
  | "ready"
  | "missing-install"
  | "missing-extractor"
  | "syncing"
  | "error";

interface PoeAssetsState {
  installPath?: string;
  extractorPath?: string;
  cacheDir?: string;
  extractorName?: string;
  manifestPath?: string;
  status: PoeAssetStatus;
  lastSyncAt?: string;
  lastError?: string;
}

const WINDOW_STATE_FLUSH_DELAY_MS = 300;
const OVERLAY_SETTLE_DELAY_MS = 150;
const OVERLAY_MIN_SIZE = { width: 430, height: 500 };

let mainWindow: BrowserWindow | null = null;
/** P9: the item check popup. Created on first use, then hidden and shown again. */
let itemCheckWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let appTray: Tray | null = null;
let isQuitting = false;
let poeAssetsSyncPromise: Promise<PoeAssetsState> | null = null;
/**
 * Upstream mines icons from a PoE1 `Content.ggpk`. The fork ships no GGG graphics and the
 * views use none, so nothing looks for a game install. Kept for upstream merges.
 */
const POE_ASSET_EXTRACTION_ENABLED: boolean = false;
let cachedWindowState: PersistedWindowState | null = null;
let pendingWindowStateFlush: NodeJS.Timeout | null = null;
let pendingOverlaySettle: NodeJS.Timeout | null = null;
/**
 * Full-size bounds to restore while the overlay is collapsed to its minibar, null
 * while it is expanded. The window itself shrinks to the minibar: a transparent
 * area is still part of the window, so it would keep catching clicks meant for the
 * game underneath.
 */
let overlayExpandedBounds: Rectangle | null = null;
/**
 * Whether the user asked for the overlay to be on screen. The overlay starts hidden;
 * only the hotkey, the tray and the main window's button show it.
 */
let overlayRequestedVisible = false;
let hotkeyState: HotkeyState = { config: { ...DEFAULT_HOTKEYS }, failed: [], problems: {} };

const devServerUrl = process.env.VITE_DEV_SERVER_URL ?? "http://127.0.0.1:5173";

function stateFilePath() {
  return path.join(app.getPath("userData"), "window-state.json");
}

function hotkeysFilePath() {
  return path.join(app.getPath("userData"), "hotkeys.json");
}

/** Only what the file holds; the defaults are added when binding. */
function readHotkeys(): Partial<HotkeyConfig> {
  try {
    return parseSavedHotkeys(JSON.parse(fs.readFileSync(hotkeysFilePath(), "utf8")));
  } catch {
    return {};
  }
}

function saveHotkeys(config: Partial<HotkeyConfig>) {
  fs.writeFileSync(hotkeysFilePath(), JSON.stringify(config, null, 2));
}

function poeAssetsStateFilePath() {
  return path.join(app.getPath("userData"), "poe-assets-state.json");
}

function poeAssetsCacheDirPath() {
  return path.join(app.getPath("userData"), "poe-assets-cache");
}

function poeAssetsManifestPath() {
  return path.join(poeAssetsCacheDirPath(), "manifest.json");
}

function readWindowState(): PersistedWindowState {
  if (!cachedWindowState) {
    try {
      cachedWindowState = JSON.parse(
        fs.readFileSync(stateFilePath(), "utf8"),
      ) as PersistedWindowState;
    } catch {
      cachedWindowState = {};
    }
  }

  return cachedWindowState;
}

function flushWindowState() {
  if (pendingWindowStateFlush) {
    clearTimeout(pendingWindowStateFlush);
    pendingWindowStateFlush = null;
  }

  if (!cachedWindowState) {
    return;
  }

  fs.mkdirSync(path.dirname(stateFilePath()), { recursive: true });
  fs.writeFileSync(stateFilePath(), JSON.stringify(cachedWindowState, null, 2), "utf8");
}

/**
 * Move/resize fire dozens of times per second while a window is being dragged.
 * Writing on every tick blocked the main process on a readFileSync + writeFileSync
 * pair each time, so the state lives in memory and is flushed once the user
 * settles — and unconditionally on shutdown, so nothing is lost.
 */
function writeWindowState(partial: PersistedWindowState) {
  cachedWindowState = { ...readWindowState(), ...partial };

  if (pendingWindowStateFlush) {
    return;
  }

  pendingWindowStateFlush = setTimeout(() => {
    pendingWindowStateFlush = null;
    flushWindowState();
  }, WINDOW_STATE_FLUSH_DELAY_MS);
}

function defaultPoeAssetsState(): PoeAssetsState {
  return {
    cacheDir: poeAssetsCacheDirPath(),
    manifestPath: poeAssetsManifestPath(),
    status: "idle",
  };
}

function readPoeAssetsState(): PoeAssetsState {
  try {
    return {
      ...defaultPoeAssetsState(),
      ...(JSON.parse(fs.readFileSync(poeAssetsStateFilePath(), "utf8")) as Partial<PoeAssetsState>),
    };
  } catch {
    return defaultPoeAssetsState();
  }
}

function writePoeAssetsState(partial: Partial<PoeAssetsState>) {
  const nextState = {
    ...readPoeAssetsState(),
    ...partial,
    cacheDir: poeAssetsCacheDirPath(),
    manifestPath: poeAssetsManifestPath(),
  };

  fs.mkdirSync(path.dirname(poeAssetsStateFilePath()), { recursive: true });
  fs.mkdirSync(poeAssetsCacheDirPath(), { recursive: true });
  fs.writeFileSync(poeAssetsStateFilePath(), JSON.stringify(nextState, null, 2), "utf8");
  return nextState;
}

function looksLikePoeInstallDirectory(candidatePath: string) {
  if (!candidatePath) {
    return false;
  }

  const expectedEntries = [
    "PathOfExile.exe",
    "PathOfExileSteam.exe",
    "Content.ggpk",
    path.join("Bundles2", "_.index.bin"),
    path.join("Bundles2", "Index.bin"),
  ];

  return expectedEntries.some((entry) => fs.existsSync(path.join(candidatePath, entry)));
}

function candidatePoeInstallPaths() {
  const programFiles = process.env["ProgramFiles"] ?? "C:\\Program Files";
  const programFilesX86 = process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
  const localAppData = process.env.LOCALAPPDATA ?? "";

  return [
    path.join(programFilesX86, "Grinding Gear Games", "Path of Exile"),
    path.join(programFiles, "Grinding Gear Games", "Path of Exile"),
    path.join(programFilesX86, "Steam", "steamapps", "common", "Path of Exile"),
    path.join(programFiles, "Steam", "steamapps", "common", "Path of Exile"),
    localAppData ? path.join(localAppData, "Programs", "Path of Exile") : "",
  ].filter(Boolean);
}

function detectPoeInstallPath() {
  if (process.platform !== "win32") {
    return undefined;
  }

  return candidatePoeInstallPaths().find((candidatePath) =>
    looksLikePoeInstallDirectory(candidatePath),
  );
}

function ensurePoeAssetsState() {
  const currentState = readPoeAssetsState();

  if (currentState.installPath && looksLikePoeInstallDirectory(currentState.installPath)) {
    return currentState;
  }

  const detectedInstallPath = detectPoeInstallPath();

  if (!detectedInstallPath) {
    return currentState;
  }

  return writePoeAssetsState({
    installPath: detectedInstallPath,
    status: currentState.status === "idle" ? "missing-extractor" : currentState.status,
  });
}

function hasReadyPoeAssetManifest(state: PoeAssetsState) {
  return Boolean(state.manifestPath && fs.existsSync(state.manifestPath));
}

function shouldAutoSyncPoeAssets(state: PoeAssetsState) {
  if (!state.installPath || !looksLikePoeInstallDirectory(state.installPath)) {
    return false;
  }

  if (state.status === "syncing") {
    return false;
  }

  if (state.status === "ready" && hasReadyPoeAssetManifest(state)) {
    return false;
  }

  return true;
}

function miningScriptPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "scripts", "mine_poe_assets.py");
  }

  return path.join(app.getAppPath(), "scripts", "mine_poe_assets.py");
}

function getPythonCommand() {
  if (process.platform === "win32") {
    return {
      command: "py",
      args: ["-3"],
    };
  }

  return {
    command: "python3",
    args: [],
  };
}

async function runPoeAssetMining(state: PoeAssetsState) {
  if (!state.installPath || !looksLikePoeInstallDirectory(state.installPath)) {
    return writePoeAssetsState({
      status: "missing-install",
      lastError: t("electron.setPoeFolder"),
    });
  }

  const scriptPath = miningScriptPath();

  if (!fs.existsSync(scriptPath)) {
    return writePoeAssetsState({
      status: "error",
      lastError: t("electron.miningScriptNotFound"),
    });
  }

  const syncingState = writePoeAssetsState({
    installPath: state.installPath,
    extractorPath: state.extractorPath,
    status: "syncing",
    lastError: undefined,
  });

  const python = getPythonCommand();
  const args = [
    ...python.args,
    scriptPath,
    "--poe-dir",
    syncingState.installPath!,
    "--out-dir",
    poeAssetsCacheDirPath(),
  ];

  if (syncingState.extractorPath) {
    args.push("--lib-path", syncingState.extractorPath);
  }

  return await new Promise<PoeAssetsState>((resolve) => {
    execFile(
      python.command,
      args,
      {
        // Not app.getAppPath(): once packaged that resolves to app.asar, which is
        // a file, and spawning with a non-directory cwd fails with ENOENT.
        // Every path handed to the script is absolute, so cwd only needs to exist.
        cwd: app.getPath("userData"),
        env: process.env,
        maxBuffer: 8 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        const output = `${stdout}`.trim() || `${stderr}`.trim();
        let result: Partial<PoeAssetsState> = {};

        try {
          result = output ? (JSON.parse(output) as Partial<PoeAssetsState>) : {};
        } catch {
          result = {
            status: "error",
            lastError: output || error?.message || t("electron.miningFailed"),
          };
        }

        if (error && !result.status) {
          result.status = "error";
          result.lastError = output || error.message;
        }

        const nextState = writePoeAssetsState({
          installPath: syncingState.installPath,
          extractorPath: syncingState.extractorPath,
          status: result.status ?? "error",
          extractorName: result.extractorName,
          lastSyncAt: result.status === "ready" ? new Date().toISOString() : syncingState.lastSyncAt,
          lastError: result.lastError,
        });

        resolve(nextState);
      },
    );
  });
}

function queueAutomaticPoeAssetSync(force = false) {
  const state = ensurePoeAssetsState();

  if (!force && !shouldAutoSyncPoeAssets(state)) {
    return poeAssetsSyncPromise ?? Promise.resolve(state);
  }

  if (poeAssetsSyncPromise) {
    return poeAssetsSyncPromise;
  }

  poeAssetsSyncPromise = runPoeAssetMining(state).finally(() => {
    poeAssetsSyncPromise = null;
  });

  return poeAssetsSyncPromise;
}

function rendererIndexPath() {
  return path.join(__dirname, "../dist/index.html");
}

/** The only page the app's windows may show. */
function rendererUrl() {
  return app.isPackaged ? pathToFileURL(rendererIndexPath()).href : devServerUrl;
}

function loadRendererWindow(window: BrowserWindow, hash = "") {
  if (!app.isPackaged) {
    const url = hash ? `${devServerUrl}/#${hash}` : devServerUrl;
    void window.loadURL(url);
    return;
  }

  void window.loadFile(rendererIndexPath(), { hash });
}

function trayIconPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "tray-icon.ico");
  }

  return path.join(app.getAppPath(), "build/icon.ico");
}

function attachExternalLinkHandlers(window: BrowserWindow) {
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalHttpUrl(url)) {
      void shell.openExternal(url);
    }

    return { action: "deny" };
  });

  window.webContents.on("will-navigate", (event, url) => {
    // A reload, by the app or by Vite's hot reload. Hash routes do not get here.
    if (isSamePage(url, rendererUrl())) {
      return;
    }

    event.preventDefault();

    if (isExternalHttpUrl(url)) {
      void shell.openExternal(url);
    }
  });
}

async function resolvePobSource(sourceType: ImportSourceType, sourceValue: string) {
  const trimmed = sourceValue.trim();

  if (!trimmed) {
    throw new Error(t("electron.emptyImport"));
  }

  if (sourceType === "file") {
    return assertPobXml(trimmed);
  }

  if (sourceType === "code") {
    return isPobXml(trimmed) ? assertPobXml(trimmed) : decodePobCodeToXml(trimmed);
  }

  const downloaded = await downloadPobText(normalizePobLink(trimmed));

  return isPobXml(downloaded)
    ? assertPobXml(downloaded)
    : decodePobCodeToXml(downloaded);
}

function saveBounds(key: "mainBounds" | "overlayBounds", window: BrowserWindow) {
  if (window.isDestroyed()) {
    return;
  }

  const bounds = key === "overlayBounds" ? persistableOverlayBounds(window) : window.getBounds();

  if (key === "mainBounds") {
    writeWindowState({ mainBounds: bounds });
    return;
  }

  writeWindowState({ overlayBounds: bounds });
}

/**
 * While collapsed, what is worth remembering is the full panel at the minibar's
 * current position — never the minibar's own size, or the next start would open a
 * sliver of a window.
 */
function persistableOverlayBounds(window: BrowserWindow): Rectangle {
  const current = window.getBounds();

  return overlayExpandedBounds
    ? normalizeOverlayBounds({ ...overlayExpandedBounds, x: current.x, y: current.y })
    : normalizeOverlayBounds(current);
}

function getPrimaryWorkArea() {
  return screen.getPrimaryDisplay();
}

interface OverlaySizeHint {
  width?: number;
  height?: number;
}

function getPrimaryWorkAreaBounds() {
  return getPrimaryWorkArea().workArea;
}

function clampBoundsToPrimaryDisplay(bounds: Rectangle, minimum: OverlaySizeHint = OVERLAY_MIN_SIZE): Rectangle {
  const { x, y, width, height } = getPrimaryWorkAreaBounds();
  const minimumWidth = Math.min(minimum.width ?? OVERLAY_MIN_SIZE.width, width);
  const minimumHeight = Math.min(minimum.height ?? OVERLAY_MIN_SIZE.height, height);
  const clampedWidth = Math.min(Math.max(bounds.width, minimumWidth), width);
  const clampedHeight = Math.min(Math.max(bounds.height, minimumHeight), height);

  return {
    width: clampedWidth,
    height: clampedHeight,
    x: Math.min(Math.max(bounds.x, x), x + width - clampedWidth),
    y: Math.min(Math.max(bounds.y, y), y + height - clampedHeight),
  };
}

function areBoundsEqual(left: Rectangle, right: Rectangle) {
  return (
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height
  );
}

function isBoundsInsideArea(bounds: Rectangle, area: Rectangle) {
  return (
    bounds.x >= area.x &&
    bounds.y >= area.y &&
    bounds.x + bounds.width <= area.x + area.width &&
    bounds.y + bounds.height <= area.y + area.height
  );
}

function getRectIntersectionArea(left: Rectangle, right: Rectangle) {
  const overlapWidth = Math.max(
    0,
    Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x),
  );
  const overlapHeight = Math.max(
    0,
    Math.min(left.y + left.height, right.y + right.height) - Math.max(left.y, right.y),
  );

  return overlapWidth * overlapHeight;
}

function normalizeOverlayBounds(bounds: Rectangle, minimum: OverlaySizeHint = OVERLAY_MIN_SIZE) {
  const primaryDisplay = getPrimaryWorkArea();
  const primaryBounds = primaryDisplay.workArea;
  const clampedBounds = clampBoundsToPrimaryDisplay(bounds, minimum);

  if (isBoundsInsideArea(bounds, primaryBounds)) {
    return clampedBounds;
  }

  const matchingDisplay = screen.getDisplayMatching(bounds);
  const overlapWithPrimary = getRectIntersectionArea(bounds, primaryBounds);

  if (matchingDisplay.id === primaryDisplay.id && overlapWithPrimary > 0) {
    return clampedBounds;
  }

  return getCenteredOverlayBounds(
    {
      width: clampedBounds.width,
      height: clampedBounds.height,
    },
    minimum,
  );
}

function getCenteredOverlayBounds(size?: OverlaySizeHint, minimum: OverlaySizeHint = OVERLAY_MIN_SIZE): Rectangle {
  const { x, y, width, height } = getPrimaryWorkAreaBounds();
  const overlayWidth = size?.width ?? 450;
  const overlayHeight = size?.height ?? 540;

  return clampBoundsToPrimaryDisplay(
    {
      width: overlayWidth,
      height: overlayHeight,
      x: Math.round(x + (width - overlayWidth) / 2),
      y: Math.round(y + (height - overlayHeight) / 2),
    },
    minimum,
  );
}

function getInitialOverlayBounds(persisted: PersistedWindowState) {
  const persistedOverlayBounds = persisted.overlayBounds;
  const overlaySizeHint: OverlaySizeHint = {
    width: persistedOverlayBounds?.width,
    height: persistedOverlayBounds?.height,
  };

  if (persistedOverlayBounds) {
    return normalizeOverlayBounds(persistedOverlayBounds);
  }

  return getCenteredOverlayBounds(overlaySizeHint);
}

function setOverlayBounds(nextBounds: Rectangle) {
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    return;
  }

  const normalizedBounds = normalizeOverlayBounds(nextBounds, currentOverlayMinimum());
  const currentBounds = overlayWindow.getBounds();

  if (areBoundsEqual(currentBounds, normalizedBounds)) {
    return;
  }

  overlayWindow.setBounds(normalizedBounds);
}

/**
 * Re-clamping on every move event fought the user's drag, and the old
 * re-entrancy flag could not prevent it: setBounds emits its own move event,
 * which Windows delivers asynchronously, long after a synchronous flag was
 * cleared. Instead we wait for the drag to settle and normalize once.
 *
 * The follow-up event that setBounds triggers schedules one more pass, which is
 * a no-op because normalizing already-normalized bounds is idempotent.
 */
function scheduleOverlaySettle() {
  if (pendingOverlaySettle) {
    clearTimeout(pendingOverlaySettle);
  }

  pendingOverlaySettle = setTimeout(() => {
    pendingOverlaySettle = null;

    if (!overlayWindow || overlayWindow.isDestroyed()) {
      return;
    }

    ensureOverlayWindowPosition();
    saveBounds("overlayBounds", overlayWindow);
  }, OVERLAY_SETTLE_DELAY_MS);
}

function recenterOverlayWindow() {
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    return;
  }

  const currentBounds = overlayWindow.getBounds();

  setOverlayBounds(
    getCenteredOverlayBounds(
      {
        width: currentBounds.width,
        height: currentBounds.height,
      },
      currentOverlayMinimum(),
    ),
  );
}

function ensureOverlayWindowPosition() {
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    return;
  }

  setOverlayBounds(overlayWindow.getBounds());
}

/** Collapsed, the minibar is the size to keep; only its position is clamped. */
function currentOverlayMinimum(): OverlaySizeHint {
  if (overlayExpandedBounds && overlayWindow && !overlayWindow.isDestroyed()) {
    const { width, height } = overlayWindow.getBounds();
    return { width, height };
  }

  return OVERLAY_MIN_SIZE;
}

/**
 * Collapse the overlay window to `size` (the minibar), or restore it with null.
 * Idempotent both ways: collapsing again only resizes, expanding while expanded
 * does nothing. The panel reopens where the minibar was dragged to, clamped so the
 * whole panel stays on screen.
 */
function setOverlayMinimized(size: { width: number; height: number } | null) {
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    return;
  }

  const current = overlayWindow.getBounds();

  if (size === null) {
    if (!overlayExpandedBounds) return;

    const restored = normalizeOverlayBounds({ ...overlayExpandedBounds, x: current.x, y: current.y });
    overlayExpandedBounds = null;
    overlayWindow.setResizable(true);
    overlayWindow.setBounds(restored);
    overlayWindow.setMinimumSize(OVERLAY_MIN_SIZE.width, OVERLAY_MIN_SIZE.height);
    return;
  }

  if (!overlayExpandedBounds) {
    overlayExpandedBounds = normalizeOverlayBounds(current);
  }

  overlayWindow.setMinimumSize(size.width, size.height);
  overlayWindow.setResizable(false);
  overlayWindow.setBounds({ x: current.x, y: current.y, width: size.width, height: size.height });
}

function parseOverlaySize(size: unknown): { width: number; height: number } | null {
  if (size === null) return null;

  const { width, height } = (size ?? {}) as { width?: unknown; height?: unknown };
  const valid = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;

  if (!valid(width) || !valid(height)) {
    throw new Error(`Invalid overlay size: ${JSON.stringify(size)}`);
  }

  return { width, height };
}

/**
 * Raise the overlay above the game. Only for a window already on screen: on Windows,
 * re-applying the topmost z-order and `moveTop` to the still-hidden overlay at
 * startup mapped its HWND without Chromium ever painting it, leaving an invisible
 * pane over the screen that swallowed every click until the hotkey hid it.
 */
function promoteOverlayWindow() {
  if (!overlayWindow || overlayWindow.isDestroyed() || !overlayWindow.isVisible()) {
    return;
  }

  overlayWindow.setIgnoreMouseEvents(false);

  if (process.platform === "win32") {
    overlayWindow.setAlwaysOnTop(true, "screen-saver", 1);
    overlayWindow.setFullScreenable(false);
    overlayWindow.moveTop();
    return;
  }

  overlayWindow.setAlwaysOnTop(true, "floating");
}

function shutdownApplication() {
  if (isQuitting) {
    return;
  }

  isQuitting = true;
  globalShortcut.unregisterAll();

  // Main window bounds reach the cache synchronously, but the overlay's only do
  // so once the drag settles — a quit inside that window would drop them.
  if (pendingOverlaySettle && overlayWindow && !overlayWindow.isDestroyed()) {
    clearTimeout(pendingOverlaySettle);
    pendingOverlaySettle = null;
    saveBounds("overlayBounds", overlayWindow);
  }

  flushWindowState();

  if (appTray) {
    appTray.destroy();
    appTray = null;
  }

  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.destroy();
  }

  itemClipboard.stop();
  if (itemCheckWindow && !itemCheckWindow.isDestroyed()) {
    itemCheckWindow.destroy();
  }

  app.quit();
}

function restoreMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  mainWindow.setSkipTaskbar(false);
  mainWindow.show();

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }

  mainWindow.focus();
}

function minimizeMainWindowToTray() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  mainWindow.setSkipTaskbar(true);
  mainWindow.hide();
}

/** Labels are resolved at build time, so this is re-run whenever the locale changes. */
function buildTrayMenu() {
  return Menu.buildFromTemplate([
    {
      label: t("electron.trayOpen"),
      click: () => {
        restoreMainWindow();
      },
    },
    {
      label: t("electron.trayShowOverlay"),
      click: () => {
        if (!overlayWindow || overlayWindow.isDestroyed()) {
          return;
        }

        showOverlayWindow();
      },
    },
    { type: "separator" },
    {
      label: t("electron.trayQuit"),
      click: () => {
        shutdownApplication();
      },
    },
  ]);
}

function createTray() {
  if (appTray) {
    return;
  }

  appTray = new Tray(nativeImage.createFromPath(trayIconPath()));
  appTray.setToolTip("Exile Build PoE2");
  appTray.setContextMenu(buildTrayMenu());

  appTray.on("click", () => {
    restoreMainWindow();
  });
}

function rebuildTrayMenu() {
  appTray?.setContextMenu(buildTrayMenu());
}

function createMainWindow() {
  const savedBounds = reachableBounds(
    readWindowState().mainBounds,
    screen.getAllDisplays().map((display) => display.workArea),
  );

  mainWindow = new BrowserWindow({
    width: savedBounds?.width ?? 1460,
    height: savedBounds?.height ?? 920,
    x: savedBounds?.x,
    y: savedBounds?.y,
    minWidth: 1180,
    minHeight: 780,
    backgroundColor: "#14110f",
    titleBarStyle: "hiddenInset",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  attachExternalLinkHandlers(mainWindow);
  loadRendererWindow(mainWindow);

  mainWindow.on("close", (event) => {
    if (mainWindow) {
      saveBounds("mainBounds", mainWindow);
    }

    if (isQuitting || process.platform === "darwin" || !mainWindow) {
      return;
    }

    event.preventDefault();

    const action = dialog.showMessageBoxSync(mainWindow, {
      type: "question",
      buttons: [t("electron.dialogClose"), t("electron.dialogMinimize"), t("electron.dialogCancel")],
      defaultId: 1,
      cancelId: 2,
      noLink: true,
      title: t("electron.dialogTitle"),
      message: t("electron.dialogMessage"),
      detail: t("electron.dialogDetail"),
    });

    if (action === 0) {
      // Not from inside this handler: the close was prevented above, and Electron takes that as
      // cancelling a quit under way. The windows would go, the process would stay.
      setImmediate(shutdownApplication);
      return;
    }

    if (action === 1) {
      minimizeMainWindowToTray();
    }
  });

  mainWindow.on("minimize", () => {
    if (process.platform !== "win32" || isQuitting) {
      return;
    }

    minimizeMainWindowToTray();
  });

  // Back to the game: the hotkeys work again even when a recording was left open.
  mainWindow.on("blur", () => suspendShortcuts(false));

  mainWindow.on("closed", () => {
    suspendShortcuts(false);
    mainWindow = null;

    if (process.platform !== "darwin") {
      shutdownApplication();
    }
  });

  mainWindow.on("move", () => {
    if (mainWindow) {
      saveBounds("mainBounds", mainWindow);
    }
  });

  mainWindow.on("resize", () => {
    if (mainWindow) {
      saveBounds("mainBounds", mainWindow);
    }
  });
}

function createOverlayWindow() {
  const persisted = readWindowState();
  const initialBounds = getInitialOverlayBounds(persisted);

  overlayWindow = new BrowserWindow({
    width: initialBounds.width,
    height: initialBounds.height,
    x: initialBounds.x,
    y: initialBounds.y,
    show: false,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    fullscreenable: false,
    backgroundColor: "#00000000",
    title: "Exile Build PoE2 Overlay",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  overlayWindow.setMinimumSize(OVERLAY_MIN_SIZE.width, OVERLAY_MIN_SIZE.height);

  attachExternalLinkHandlers(overlayWindow);
  loadRendererWindow(overlayWindow, "/overlay");
  overlayRequestedVisible = false;

  // Safety net for the startup bug above: if anything maps the overlay before the
  // user asked for it, take it back down instead of leaving a click-eating pane.
  overlayWindow.once("ready-to-show", hideUnrequestedOverlay);
  setTimeout(hideUnrequestedOverlay, 2000);

  overlayWindow.on("show", () => {
    promoteOverlayWindow();
    setTimeout(promoteOverlayWindow, 120);
  });

  overlayWindow.on("close", () => {
    if (overlayWindow) {
      saveBounds("overlayBounds", overlayWindow);
    }
  });

  overlayWindow.on("closed", () => {
    overlayWindow = null;
    overlayExpandedBounds = null;
  });

  overlayWindow.on("move", scheduleOverlaySettle);
  overlayWindow.on("resize", scheduleOverlaySettle);
}

/** `opened`: the shortcut has just shown the hidden overlay. */
function emitShortcut(shortcut: ShortcutName, opened = false) {
  for (const target of [mainWindow, overlayWindow]) {
    if (target && !target.isDestroyed()) {
      target.webContents.send("shortcut", shortcut, opened);
    }
  }
}

function toggleOverlayVisibility() {
  if (!overlayWindow) {
    return;
  }

  if (overlayWindow.isVisible()) {
    overlayRequestedVisible = false;
    overlayWindow.hide();
    return;
  }

  showOverlayWindow();
}

function showOverlayWindow() {
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    return;
  }

  overlayRequestedVisible = true;
  ensureOverlayWindowPosition();
  overlayWindow.showInactive();
  promoteOverlayWindow();
}

function hideUnrequestedOverlay() {
  if (!overlayWindow || overlayWindow.isDestroyed() || overlayRequestedVisible) {
    return;
  }

  if (overlayWindow.isVisible()) {
    console.warn("[overlay] Hiding an overlay window that was shown without a request");
    overlayWindow.hide();
  }
}

/* ── Auto-updater ── */

function setupAutoUpdater() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("update-available", (info) => {
    const version = info.version;
    for (const win of [mainWindow, overlayWindow]) {
      if (win && !win.isDestroyed()) {
        win.webContents.send("updater:update-available", version);
      }
    }
  });

  autoUpdater.on("download-progress", (progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("updater:download-progress", Math.round(progress.percent));
    }
  });

  autoUpdater.on("update-downloaded", () => {
    for (const win of [mainWindow, overlayWindow]) {
      if (win && !win.isDestroyed()) {
        win.webContents.send("updater:update-downloaded");
      }
    }
  });

  autoUpdater.on("update-not-available", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("updater:up-to-date");
    }
  });

  autoUpdater.on("error", (err) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("updater:error", err.message);
    }
  });

  // Check for updates after a short delay so the window is ready
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {});
  }, 5_000);
}

/**
 * Reports which actions could not be bound and why, so the UI can say so instead of
 * pretending the rebind worked. The rules (reserved keys, double use) are in hotkeys.ts.
 */
function registerShortcuts(): HotkeyState {
  // Electron refuses every registration while the shortcuts are suspended for a recording.
  suspendShortcuts(false);
  globalShortcut.unregisterAll();

  hotkeyState = bindHotkeys(readHotkeys(), (accelerator, action) =>
    globalShortcut.register(accelerator, () => {
      if (action === "toggle-overlay") {
        toggleOverlayVisibility();
        return;
      }
      // P8, P10: the cards of the next passive and of the search texts live in the overlay, so their hotkeys bring a hidden overlay up.
      const opened =
        (action === "next-passive" || action === "copy-passive-search" || action === "copy-search-text" || action === "zone-card") &&
        !!overlayWindow &&
        !overlayWindow.isVisible();
      if (opened) showOverlayWindow();
      emitShortcut(action, opened);
    }),
  );

  for (const action of hotkeyState.failed) {
    console.warn(`[Hotkeys] Not bound (${hotkeyState.problems[action]?.reason}): ${action} → ${hotkeyState.config[action]}`);
  }

  for (const target of [mainWindow, overlayWindow]) {
    if (target && !target.isDestroyed()) target.webContents.send("hotkeys:changed", hotkeyState);
  }
  return hotkeyState;
}

/**
 * While the player records a hotkey the app lets go of its own ones. Otherwise pressing one that
 * is in use would trigger its action and never reach the window that records.
 */
function suspendShortcuts(suspended: boolean) {
  if (suspended === globalShortcut.isSuspended()) return;
  // The popup's Escape must not be left behind when the popup closes during the recording.
  if (suspended) hideItemPopup();
  globalShortcut.setSuspended(suspended);
}

/** Returns the names of the written files, or null when the user cancelled. */
async function exportBuildPlannerFiles(window: BrowserWindow, target: unknown, value: unknown) {
  const files = parsePlannerFiles(value);
  const dir = buildPlannerDir(app.getPath("documents"));

  try {
    if (target === "file") {
      const { canceled, filePath } = await dialog.showSaveDialog(window, {
        defaultPath: path.join(app.getPath("documents"), `${toFileStem(files[0].name)}.build`),
        filters: [{ name: "Path of Exile 2 Build Planner", extensions: ["build"] }],
      });

      if (canceled || !filePath) return null;

      writeFileWhole(filePath, files[0].content);
      return [filePath];
    }

    return await writePlannerFiles(dir, files, async (fileNames) => {
      const { response } = await dialog.showMessageBox(window, {
        type: "question",
        buttons: [t("electron.plannerKeepBoth"), t("electron.plannerReplace"), t("electron.dialogCancel")],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
        title: t("electron.plannerConflictTitle"),
        message: t("electron.plannerConflict"),
        detail: fileNames.join("\n"),
      });

      return (["keep-both", "replace"] as const)[response] ?? "cancel";
    });
  } catch (error) {
    console.error("[BuildPlanner] Export failed:", error);
    throw new Error(
      t("electron.plannerWriteFailed", { reason: error instanceof Error ? error.message : String(error) }),
      { cause: error },
    );
  }
}

/* ── Item check (P9) ── */

const ITEM_POPUP_WIDTH = 380;
const ITEM_POPUP_MAX_HEIGHT = 720;
const ITEM_POPUP_MOUSE_POLL_MS = 120;
/** A result is a few kilobytes; anything far larger did not come from the app's own renderer. */
const ITEM_RESULT_MAX_JSON = 200_000;

interface ItemPopupSettings {
  position: ItemPopupPosition;
  seconds: number;
  closeOnMouseMove: boolean;
}

interface ItemPopupSession {
  settings: ItemPopupSettings;
  origin: { x: number; y: number };
  bounds: Rectangle | null;
  closeTimer: NodeJS.Timeout | null;
  mouseTimer: NodeJS.Timeout | null;
}

let itemPopup: ItemPopupSession | null = null;
/** The popup's page listens for results only once React has mounted it; until then the result waits. */
let itemPopupReady = false;
let pendingItemResult: { result: unknown; blink: boolean } | null = null;

/**
 * Item texts go to the main window, which knows the builds, and nowhere else. The watcher keeps no
 * text, only a hash of the last one.
 */
const itemClipboard = new ItemClipboardWatcher({
  readText: () => clipboard.readText(),
  onItemText: (text) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("itemcheck:text", text);
    }
  },
});

function parseItemPopupRequest(payload: unknown): { result: unknown; blink: boolean; settings: ItemPopupSettings } {
  const { result, blink, settings } = (payload ?? {}) as { result?: unknown; blink?: unknown; settings?: Partial<ItemPopupSettings> };
  if (!result || typeof result !== "object" || JSON.stringify(result).length > ITEM_RESULT_MAX_JSON) {
    throw new Error("Invalid item check result");
  }
  const position = ITEM_POPUP_POSITIONS.includes(settings?.position as ItemPopupPosition)
    ? (settings!.position as ItemPopupPosition)
    : "cursor";
  const seconds = Math.max(3, Math.min(60, Math.round(Number(settings?.seconds)) || 8));
  return { result, blink: blink !== false, settings: { position, seconds, closeOnMouseMove: settings?.closeOnMouseMove !== false } };
}

function createItemCheckWindow() {
  itemCheckWindow = new BrowserWindow({
    width: ITEM_POPUP_WIDTH,
    height: 240,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    // Never takes the focus from the game, also not when clicked; Esc is caught while it is open.
    focusable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: "#0d0f13",
    title: "Exile Build PoE2 Item Check",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  attachExternalLinkHandlers(itemCheckWindow);
  itemPopupReady = false;
  itemCheckWindow.webContents.on("did-start-loading", () => {
    itemPopupReady = false;
  });
  loadRendererWindow(itemCheckWindow, "/item-check");
  itemCheckWindow.on("closed", () => {
    itemCheckWindow = null;
    itemPopupReady = false;
    pendingItemResult = null;
    endItemPopup();
  });

  return itemCheckWindow;
}

function sendItemResult(window: BrowserWindow, result: unknown, blink: boolean) {
  if (itemPopupReady) {
    pendingItemResult = null;
    window.webContents.send("itemcheck:result", result, blink);
  } else {
    pendingItemResult = { result, blink };
  }
}

/** Hands the result to the popup; it reports its height, and only then is it placed and shown. */
function showItemPopup(payload: unknown) {
  const { result, blink, settings } = parseItemPopupRequest(payload);
  const window = itemCheckWindow && !itemCheckWindow.isDestroyed() ? itemCheckWindow : createItemCheckWindow();

  endItemPopup();
  itemPopup = {
    settings,
    origin: screen.getCursorScreenPoint(),
    bounds: null,
    closeTimer: null,
    mouseTimer: null,
  };
  sendItemResult(window, result, blink);
}

function placeAndRevealItemPopup(size: unknown) {
  const window = itemCheckWindow;
  const session = itemPopup;
  if (!window || window.isDestroyed() || !session) return;

  const { height } = (size ?? {}) as { height?: unknown };
  const contentHeight = Number.isFinite(height) ? Math.round(height as number) : 240;
  const display = screen.getDisplayNearestPoint(session.origin);
  const bounds = placeItemPopup(
    session.settings.position,
    session.origin,
    { width: ITEM_POPUP_WIDTH, height: Math.max(80, Math.min(ITEM_POPUP_MAX_HEIGHT, contentHeight)) },
    display.workArea,
  );

  session.bounds = bounds;
  window.setBounds(bounds);

  if (!window.isVisible()) {
    window.showInactive();
    if (process.platform === "win32") {
      window.setAlwaysOnTop(true, "screen-saver", 2);
      window.moveTop();
    } else {
      window.setAlwaysOnTop(true, "floating");
    }
  }

  armItemPopupTimers(session);
}

function armItemPopupTimers(session: ItemPopupSession) {
  if (session.closeTimer) clearTimeout(session.closeTimer);
  const closeLater = (ms: number) => {
    session.closeTimer = setTimeout(() => {
      // Kept open while the pointer rests on it.
      const pointer = screen.getCursorScreenPoint();
      const bounds = session.bounds;
      const isInside =
        bounds &&
        pointer.x >= bounds.x &&
        pointer.x <= bounds.x + bounds.width &&
        pointer.y >= bounds.y &&
        pointer.y <= bounds.y + bounds.height;
      if (isInside) closeLater(1000);
      else hideItemPopup();
    }, ms);
  };
  closeLater(session.settings.seconds * 1000);

  if (session.settings.closeOnMouseMove && !session.mouseTimer) {
    session.mouseTimer = setInterval(() => {
      if (movedAway(session.origin, screen.getCursorScreenPoint(), session.bounds)) hideItemPopup();
    }, ITEM_POPUP_MOUSE_POLL_MS);
  }

  if (!globalShortcut.isRegistered("Escape")) {
    try {
      globalShortcut.register("Escape", hideItemPopup);
    } catch {
      // Another app holds Escape; the popup still closes by itself.
    }
  }
}

function endItemPopup() {
  if (itemPopup) {
    if (itemPopup.closeTimer) clearTimeout(itemPopup.closeTimer);
    if (itemPopup.mouseTimer) clearInterval(itemPopup.mouseTimer);
    itemPopup = null;
  }
  // Escape belongs to the game again as soon as the popup is gone.
  if (globalShortcut.isRegistered("Escape") && !Object.values(hotkeyState.config).includes("Escape")) {
    globalShortcut.unregister("Escape");
  }
}

function hideItemPopup() {
  endItemPopup();
  if (itemCheckWindow && !itemCheckWindow.isDestroyed() && itemCheckWindow.isVisible()) {
    itemCheckWindow.hide();
  }
}

/* ── Client.txt ── */

const clientLog = new ClientLogWatcher(
  () => findClientLog(process.env, app.getPath("home")),
  (status) => {
    for (const win of [mainWindow, overlayWindow]) {
      if (win && !win.isDestroyed()) {
        win.webContents.send("clientlog:changed", status);
      }
    }
  },
);

function clientLogConfigPath() {
  return path.join(app.getPath("userData"), "client-log.json");
}

function readClientLogPath(): string | undefined {
  try {
    const { path: filePath } = JSON.parse(fs.readFileSync(clientLogConfigPath(), "utf8"));
    return typeof filePath === "string" ? filePath : undefined;
  } catch {
    return undefined;
  }
}

/** Without a path the app looks for the log itself. */
function setClientLogPath(filePath?: string) {
  fs.writeFileSync(clientLogConfigPath(), JSON.stringify({ path: filePath }, null, 2));
  return clientLog.watch(filePath);
}

async function chooseClientLog(window: BrowserWindow) {
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    defaultPath: clientLog.status().path,
    filters: [{ name: "Client.txt", extensions: ["txt"] }],
    properties: ["openFile"],
  });

  return canceled ? clientLog.status() : setClientLogPath(filePaths[0]);
}

/**
 * One copy of the app at a time. Launching it again from a shortcut while it sat in
 * the tray used to start a second copy with its own overlay window, whose hotkey
 * could not register — leaving an overlay the hotkey did not control. A second
 * launch now just brings the running copy's window back.
 */
const hasInstanceLock = app.requestSingleInstanceLock();

if (!hasInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    restoreMainWindow();
  });
}

app.whenReady().then(() => {
  if (!hasInstanceLock) {
    return;
  }

  loadLocale();
  createMainWindow();
  createOverlayWindow();
  createTray();
  registerShortcuts();
  void clientLog.watch(readClientLogPath());
  if (POE_ASSET_EXTRACTION_ENABLED) {
    void queueAutomaticPoeAssetSync();
  }
  setupAutoUpdater();

  screen.on("display-added", ensureOverlayWindowPosition);
  screen.on("display-removed", ensureOverlayWindowPosition);
  screen.on("display-metrics-changed", ensureOverlayWindowPosition);

  ipcMain.handle("app:toggle-overlay", async () => {
    toggleOverlayVisibility();
  });

  ipcMain.handle("overlay:reset-position", async () => {
    recenterOverlayWindow();
  });

  ipcMain.handle("overlay:set-minimized", async (_event, size: unknown) => {
    setOverlayMinimized(parseOverlaySize(size));
  });

  ipcMain.handle("pob:resolve-source", async (_event, sourceType: ImportSourceType, sourceValue: string) => {
    return resolvePobSource(sourceType, sourceValue);
  });

  ipcMain.handle("buildplanner:export", async (event, target: unknown, files: unknown) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    return window ? exportBuildPlannerFiles(window, target, files) : null;
  });

  // P8: the "Next" file is rewritten without a dialog, but never over a file that is not ours.
  ipcMain.handle("buildplanner:write-next", async (_event, content: unknown) => {
    return writeNextFile(buildPlannerDir(app.getPath("documents")), parseNextFile(content));
  });

  ipcMain.handle("buildplanner:remove-next", async (_event, name: unknown) => {
    if (typeof name !== "string" || name.length > 1000) throw new Error("Invalid build name");
    return removeNextFile(buildPlannerDir(app.getPath("documents")), name);
  });

  ipcMain.handle("clientlog:get", async () => clientLog.status());

  // P8: search texts for the game. Writing only; the text is neither kept nor logged.
  ipcMain.handle("clipboard:write-text", async (_event, text: unknown) => {
    if (typeof text === "string" && text.length <= 1000) clipboard.writeText(text);
  });

  // P9: the main window switches the clipboard watcher on and off (setting "watch", default on).
  ipcMain.handle("itemcheck:watch", async (_event, enabled: unknown) => {
    itemClipboard.setEnabled(enabled === true);
    // Loaded ahead, so the first popup opens without waiting for the page.
    if (enabled === true && (!itemCheckWindow || itemCheckWindow.isDestroyed())) createItemCheckWindow();
    return itemClipboard.isRunning;
  });

  ipcMain.handle("itemcheck:show", async (_event, payload: unknown) => {
    showItemPopup(payload);
  });

  ipcMain.handle("itemcheck:ready", async (event) => {
    if (!itemCheckWindow || event.sender !== itemCheckWindow.webContents) return;
    itemPopupReady = true;
    if (pendingItemResult) sendItemResult(itemCheckWindow, pendingItemResult.result, pendingItemResult.blink);
  });

  ipcMain.handle("itemcheck:resize", async (event, size: unknown) => {
    if (itemCheckWindow && event.sender === itemCheckWindow.webContents) placeAndRevealItemPopup(size);
  });

  ipcMain.handle("itemcheck:close", async () => {
    hideItemPopup();
  });

  ipcMain.handle("clientlog:choose", async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    return window ? chooseClientLog(window) : clientLog.status();
  });

  ipcMain.handle("clientlog:find", async () => setClientLogPath());

  ipcMain.handle("app:set-locale", async (_event, locale: string) => {
    if (!isSupportedLocale(locale)) {
      console.warn(`[i18n] Ignoring unsupported locale from renderer: ${locale}`);
      return;
    }

    saveLocale(locale);
    rebuildTrayMenu();
  });

  ipcMain.handle("hotkeys:get", async () => {
    return hotkeyState;
  });

  ipcMain.handle("hotkeys:set", async (_event, action: HotkeyAction, accelerator: string) => {
    const change = changeHotkey(readHotkeys(), action, accelerator);
    if ("rejected" in change) return { ...registerShortcuts(), rejected: change.rejected };
    saveHotkeys(change.saved);
    return registerShortcuts();
  });

  ipcMain.handle("hotkeys:record", async (_event, recording: boolean) => {
    // Only while the window has the focus; its blur ends the recording.
    suspendShortcuts(recording === true && !!mainWindow?.isFocused());
  });

  ipcMain.handle("hotkeys:reset", async () => {
    saveHotkeys({ ...DEFAULT_HOTKEYS });
    return registerShortcuts();
  });

  ipcMain.handle("updater:check", async () => {
    // False when the check failed or the app cannot update itself (null: not packaged).
    return autoUpdater.checkForUpdates().then((result) => result !== null, () => false);
  });

  ipcMain.handle("updater:download", async () => {
    return autoUpdater.downloadUpdate().catch(() => null);
  });

  ipcMain.handle("updater:install", async () => {
    autoUpdater.quitAndInstall(false, true);
  });

  ipcMain.handle("updater:get-version", async () => {
    return app.getVersion();
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
      createOverlayWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform === "darwin") {
    return;
  }

  // With no window left nothing can cancel the quit any more, so finish one that got stuck.
  if (isQuitting) {
    app.quit();
  } else {
    shutdownApplication();
  }
});

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  clientLog.stop();
  itemClipboard.stop();
  flushWindowState();
});
