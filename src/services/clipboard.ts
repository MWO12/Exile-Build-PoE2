/**
 * Puts text on the clipboard for the player to paste into the game. Writing only: the app never
 * reads the clipboard here.
 *
 * The desktop app writes through the main process, because the hotkeys fire while the game has
 * the focus, and Chromium refuses `navigator.clipboard` to a page without focus.
 */
export async function writeClipboardText(text: string): Promise<boolean> {
  try {
    if (window.desktop?.writeClipboardText) {
      await window.desktop.writeClipboardText(text);
    } else {
      await navigator.clipboard.writeText(text);
    }
    return true;
  } catch {
    return false;
  }
}
