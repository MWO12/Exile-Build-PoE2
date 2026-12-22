/** Where a window may navigate to and where it may open. Free of Electron, so it can be tested. */

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function isExternalHttpUrl(value: string) {
  return /^https?:\/\//i.test(value);
}

/** Chromium and Node escape file paths differently, and Windows ignores their case. */
function pageOf(value: string) {
  const url = new URL(value);
  const pathname = decodeURIComponent(url.pathname);
  return `${url.protocol}//${url.host}${url.protocol === "file:" ? pathname.toLowerCase() : pathname}`;
}

/** The same document, whatever the query and the hash are. */
export function isSamePage(target: string, own: string): boolean {
  try {
    return pageOf(target) === pageOf(own);
  } catch {
    return false;
  }
}

/** How much of the title bar has to be on a display, so that the window can be dragged back. */
const TITLE_BAR_HEIGHT = 32;
const GRAB_AREA = { width: 120, height: 16 };

const overlap = (startA: number, lengthA: number, startB: number, lengthB: number) =>
  Math.min(startA + lengthA, startB + lengthB) - Math.max(startA, startB);

/** The saved bounds, or undefined when they are damaged or their title bar is on no display. */
export function reachableBounds(saved: Partial<Bounds> | undefined, workAreas: Bounds[]): Bounds | undefined {
  if (!saved || ![saved.x, saved.y, saved.width, saved.height].every(Number.isFinite)) return undefined;

  const { x, y, width, height } = saved as Bounds;
  const isReachable = workAreas.some(
    (area) =>
      overlap(x, width, area.x, area.width) >= GRAB_AREA.width &&
      overlap(y, TITLE_BAR_HEIGHT, area.y, area.height) >= GRAB_AREA.height,
  );

  return isReachable ? { x, y, width, height } : undefined;
}
