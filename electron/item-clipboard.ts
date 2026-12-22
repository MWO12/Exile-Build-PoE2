/**
 * P9: watches the clipboard for item texts that the player copies in Path of Exile 2 with Ctrl+C.
 * The app never presses a key itself. Free of Electron, so it can be tested.
 *
 * Privacy: the watcher keeps no clipboard text. It remembers a hash of the last text only, to see
 * that something new was copied, and hands item texts straight to the callback. Everything else is
 * dropped at once. Nothing is written to disk or to the log.
 */

import { createHash } from "node:crypto";

export const ITEM_CLIPBOARD_POLL_MS = 250;
/** Item texts are a few hundred characters; longer clipboard content is not looked at. */
export const MAX_ITEM_TEXT_LENGTH = 20_000;

const KEY_VALUE = /^[^:：]{2,40}[:：]\s*\S/;

/**
 * The cheap test of `src/services/item-text.ts`, repeated here because the main process cannot
 * import renderer code: two `Key: Value` header lines and a separator line, in any language.
 */
export function looksLikeItemText(text: string): boolean {
  if (!text || text.length > MAX_ITEM_TEXT_LENGTH) return false;
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  return KEY_VALUE.test(lines[0] ?? "") && KEY_VALUE.test(lines[1] ?? "") && lines.some((line) => line.trim() === "--------");
}

function fingerprint(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

export interface ItemClipboardOptions {
  /** Electron's `clipboard.readText` is asynchronous since Electron 4x; a plain string works as well. */
  readText: () => string | Promise<string>;
  onItemText: (text: string) => void;
  intervalMs?: number;
  setInterval?: (handler: () => void, ms: number) => unknown;
  clearInterval?: (handle: unknown) => void;
}

export class ItemClipboardWatcher {
  private handle: unknown = null;
  private lastFingerprint: string | null = null;
  /** Bumped on every start and stop, so a read still under way from before is thrown away. */
  private generation = 0;
  private reading = false;

  constructor(private readonly options: ItemClipboardOptions) {}

  get isRunning() {
    return this.handle !== null;
  }

  /**
   * Starts polling. Whatever is on the clipboard at this moment counts as seen, so an item copied
   * before the start does not pop up.
   */
  start() {
    if (this.handle !== null) return;
    const generation = ++this.generation;
    this.lastFingerprint = null;
    void this.read().then((content) => {
      if (content && generation === this.generation && this.lastFingerprint === null) this.lastFingerprint = content.fingerprint;
    });
    const schedule = this.options.setInterval ?? ((handler, ms) => setInterval(handler, ms));
    this.handle = schedule(() => void this.poll(), this.options.intervalMs ?? ITEM_CLIPBOARD_POLL_MS);
  }

  stop() {
    if (this.handle === null) return;
    const cancel = this.options.clearInterval ?? ((handle) => clearInterval(handle as NodeJS.Timeout));
    cancel(this.handle);
    this.handle = null;
    this.generation += 1;
    this.lastFingerprint = null;
  }

  setEnabled(enabled: boolean) {
    if (enabled) this.start();
    else this.stop();
  }

  /** One look at the clipboard; public for tests. Skipped while the previous look is still reading. */
  async poll() {
    if (this.reading || this.handle === null) return;
    const generation = this.generation;
    this.reading = true;
    try {
      const content = await this.read();
      // Another program holds the clipboard: nothing is known about it, so the last text stays the last one.
      if (!content) return;
      const { text, fingerprint: current } = content;
      // Not yet primed: the first read after the start only learns what was there before.
      if (generation !== this.generation || this.lastFingerprint === null) {
        if (generation === this.generation) this.lastFingerprint = current;
        return;
      }
      if (current === this.lastFingerprint) return;
      this.lastFingerprint = current;
      if (text && looksLikeItemText(text)) this.options.onItemText(text);
    } finally {
      this.reading = false;
    }
  }

  /** Null when the clipboard could not be read, which is not the same as empty. */
  private async read(): Promise<{ text: string; fingerprint: string } | null> {
    let text = "";
    try {
      text = (await this.options.readText()) ?? "";
    } catch {
      return null;
    }
    if (typeof text !== "string") text = "";
    // Long content is neither hashed in full nor passed on.
    if (text.length > MAX_ITEM_TEXT_LENGTH) {
      return { text: "", fingerprint: `long:${text.length}:${fingerprint(text.slice(0, 4096))}` };
    }
    return { text, fingerprint: fingerprint(text) };
  }
}

// ── Where the popup goes ──

export type ItemPopupPosition =
  | "cursor"
  | "cursor-left"
  | "cursor-right"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export const ITEM_POPUP_POSITIONS: ItemPopupPosition[] = [
  "cursor",
  "cursor-left",
  "cursor-right",
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
];

interface Point {
  x: number;
  y: number;
}

interface Box extends Point {
  width: number;
  height: number;
}

/** Gap between the pointer and the popup, so the popup does not sit on the item itself. */
const CURSOR_GAP = 28;
const EDGE_GAP = 16;

/**
 * Next to the pointer, but not over the game's item tooltip. The game opens the tooltip of an item on
 * the right half of the screen (inventory) to its left and the other way round, so `cursor` puts the
 * popup on the side away from the middle. The corners are fixed places on the screen.
 */
export function placeItemPopup(
  position: ItemPopupPosition,
  cursor: Point,
  size: { width: number; height: number },
  workArea: Box,
): Box {
  const width = Math.min(size.width, workArea.width);
  const height = Math.min(size.height, workArea.height);
  const clamp = (value: number, min: number, max: number) => Math.round(Math.min(Math.max(value, min), max));
  const xMax = workArea.x + workArea.width - width;
  const yMax = workArea.y + workArea.height - height;
  const corner = (right: boolean, bottom: boolean): Box => ({
    x: right ? xMax - EDGE_GAP : workArea.x + EDGE_GAP,
    y: bottom ? yMax - EDGE_GAP : workArea.y + EDGE_GAP,
    width,
    height,
  });

  switch (position) {
    case "top-left":
      return corner(false, false);
    case "top-right":
      return corner(true, false);
    case "bottom-left":
      return corner(false, true);
    case "bottom-right":
      return corner(true, true);
    default: {
      const rightHalf = cursor.x >= workArea.x + workArea.width / 2;
      let toRight = position === "cursor-right" || (position === "cursor" && rightHalf);
      const rightX = cursor.x + CURSOR_GAP;
      const leftX = cursor.x - CURSOR_GAP - width;
      // Flip when the chosen side has no room.
      if (toRight && rightX > xMax) toRight = false;
      else if (!toRight && leftX < workArea.x) toRight = true;

      return {
        x: clamp(toRight ? rightX : leftX, workArea.x, xMax),
        y: clamp(cursor.y - height / 3, workArea.y, yMax),
        width,
        height,
      };
    }
  }
}

/** Whether the pointer has moved far enough from where it was to close the popup. */
export function movedAway(origin: Point, now: Point, popup: Box | null, threshold = 140): boolean {
  if (popup && now.x >= popup.x && now.x <= popup.x + popup.width && now.y >= popup.y && now.y <= popup.y + popup.height) {
    return false;
  }
  return Math.hypot(now.x - origin.x, now.y - origin.y) > threshold;
}
