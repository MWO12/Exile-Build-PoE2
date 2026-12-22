import { describe, expect, it } from "vitest";
import { ItemClipboardWatcher, looksLikeItemText, MAX_ITEM_TEXT_LENGTH, movedAway, placeItemPopup } from "../item-clipboard";

/** P9: the clipboard watcher of the item check and where its popup goes. */

const ITEM = "Item Class: Rings\r\nRarity: Rare\r\nBlackheart\r\nIron Ring\r\n--------\r\nItem Level: 8";

function setup(initial = "") {
  let clipboard = initial;
  let tick: (() => void) | null = null;
  const seen: string[] = [];
  const watcher = new ItemClipboardWatcher({
    readText: async () => clipboard,
    onItemText: (text) => seen.push(text),
    setInterval: (handler) => {
      tick = handler;
      return 1;
    },
    clearInterval: () => {
      tick = null;
    },
  });
  const copy = async (text: string) => {
    clipboard = text;
    await watcher.poll();
  };
  return { watcher, seen, copy, ticking: () => tick !== null };
}

describe("looksLikeItemText", () => {
  it("accepts item texts in any language and nothing else", () => {
    expect(looksLikeItemText(ITEM)).toBe(true);
    expect(looksLikeItemText("Gegenstandsklasse: Ringe\nSeltenheit: Selten\nFoo\n--------\nBar")).toBe(true);
    expect(looksLikeItemText("")).toBe(false);
    expect(looksLikeItemText("hello\n--------\nworld")).toBe(false);
    expect(looksLikeItemText("Item Class: Rings\nRarity: Rare\nno separator")).toBe(false);
    expect(looksLikeItemText(`${ITEM}\n${"x".repeat(MAX_ITEM_TEXT_LENGTH)}`)).toBe(false);
  });
});

describe("ItemClipboardWatcher", () => {
  it("passes on new item texts only, once each", async () => {
    const { watcher, seen, copy } = setup();
    watcher.start();
    await watcher.poll();

    await copy("some text from a browser");
    await copy(ITEM);
    await copy(ITEM);
    await copy("https://example.com");
    expect(seen).toEqual([ITEM]);

    await copy(ITEM);
    expect(seen).toEqual([ITEM, ITEM]);
  });

  it("ignores what was on the clipboard before it started", async () => {
    const { watcher, seen, copy } = setup(ITEM);
    watcher.start();
    await watcher.poll();
    await watcher.poll();
    expect(seen).toEqual([]);

    await copy(ITEM.replace("Blackheart", "Doom Loop"));
    expect(seen).toHaveLength(1);
  });

  it("stops polling when switched off and reads nothing then", async () => {
    const { watcher, seen, copy, ticking } = setup();
    watcher.setEnabled(true);
    expect(ticking()).toBe(true);
    watcher.setEnabled(false);
    expect(ticking()).toBe(false);
    expect(watcher.isRunning).toBe(false);

    await copy(ITEM);
    expect(seen).toEqual([]);
  });

  it("survives a clipboard that cannot be read", async () => {
    const seen: string[] = [];
    const watcher = new ItemClipboardWatcher({
      readText: () => {
        throw new Error("busy");
      },
      onItemText: (text) => seen.push(text),
      setInterval: () => 1,
      clearInterval: () => {},
    });
    watcher.start();
    await expect(watcher.poll()).resolves.toBeUndefined();
    expect(seen).toEqual([]);
  });

  it("does not report the same copy again after a failed read, but does after an empty clipboard", async () => {
    let read: () => Promise<string> = async () => "";
    const fail = async () => {
      throw new Error("busy");
    };
    const seen: string[] = [];
    const watcher = new ItemClipboardWatcher({
      readText: () => read(),
      onItemText: (text) => seen.push(text),
      setInterval: () => 1,
      clearInterval: () => {},
    });
    watcher.start();
    await watcher.poll();

    for (const next of [async () => ITEM, fail, async () => ITEM]) {
      read = next;
      await watcher.poll();
    }
    expect(seen).toEqual([ITEM]);

    for (const next of [async () => "", async () => ITEM]) {
      read = next;
      await watcher.poll();
    }
    expect(seen).toEqual([ITEM, ITEM]);
  });

  it("still ignores what was there before the start when the first reads fail", async () => {
    let busy = true;
    const seen: string[] = [];
    const watcher = new ItemClipboardWatcher({
      readText: async () => {
        if (busy) throw new Error("busy");
        return ITEM;
      },
      onItemText: (text) => seen.push(text),
      setInterval: () => 1,
      clearInterval: () => {},
    });
    watcher.start();
    await watcher.poll();
    busy = false;
    await watcher.poll();
    await watcher.poll();
    expect(seen).toEqual([]);
  });
});

describe("placeItemPopup", () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1080 };
  const size = { width: 380, height: 400 };

  it("puts the popup on the side of the pointer away from the middle", () => {
    // Inventory on the right: the game's tooltip opens to the left of the item.
    expect(placeItemPopup("cursor", { x: 1500, y: 500 }, size, screen)).toMatchObject({ x: 1528, width: 380 });
    // Stash on the left: the tooltip opens to the right.
    expect(placeItemPopup("cursor", { x: 600, y: 500 }, size, screen)).toMatchObject({ x: 600 - 28 - 380 });
  });

  it("flips to the other side when there is no room, and stays on screen", () => {
    const placed = placeItemPopup("cursor-right", { x: 1800, y: 1050 }, size, screen);
    expect(placed.x).toBe(1800 - 28 - 380);
    expect(placed.y + placed.height).toBeLessThanOrEqual(1080);
    expect(placeItemPopup("cursor-left", { x: 100, y: 10 }, size, screen)).toMatchObject({ x: 128, y: 0 });
  });

  it("puts the popup in a corner of the work area", () => {
    const area = { x: 1920, y: 0, width: 1920, height: 1040 };
    expect(placeItemPopup("top-left", { x: 0, y: 0 }, size, area)).toMatchObject({ x: 1936, y: 16 });
    expect(placeItemPopup("bottom-right", { x: 0, y: 0 }, size, area)).toMatchObject({ x: 1920 + 1920 - 380 - 16, y: 1040 - 400 - 16 });
  });
});

describe("movedAway", () => {
  const popup = { x: 100, y: 100, width: 300, height: 300 };

  it("closes once the pointer moved far, but not while it rests on the popup", () => {
    expect(movedAway({ x: 50, y: 50 }, { x: 60, y: 60 }, popup)).toBe(false);
    expect(movedAway({ x: 50, y: 50 }, { x: 600, y: 50 }, popup)).toBe(true);
    expect(movedAway({ x: 50, y: 50 }, { x: 350, y: 350 }, popup)).toBe(false);
  });
});
