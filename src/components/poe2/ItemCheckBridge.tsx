import { useEffect, useRef } from "react";
import type { ItemCheckSettings } from "@/domain/models";
import { checkItemText, type ItemCheckResult } from "@/services/item-check";
import { useAppStore } from "@/store/app-store";
import { getSelectedBuild } from "@/store/selectors";

/** What the main process gets to open the popup (see `itemcheck:show` in `electron/main.ts`). */
export interface ItemCheckPayload {
  result: ItemCheckResult;
  blink: boolean;
  settings: Pick<ItemCheckSettings, "position" | "seconds" | "closeOnMouseMove">;
}

function payloadOf(result: ItemCheckResult, settings: ItemCheckSettings): ItemCheckPayload {
  const { blink, position, seconds, closeOnMouseMove } = settings;
  return { result, blink, settings: { position, seconds, closeOnMouseMove } };
}

/**
 * P9, main window only (it knows the builds and stays loaded in the tray): switches the clipboard
 * watcher on and off, turns each copied item text into a result for the popup, and shows the last
 * result again on its hotkey. The item text itself is dropped right after the check; only the
 * result stays in memory, until the next one.
 */
export function ItemCheckBridge() {
  const { state } = useAppStore();
  const stateRef = useRef(state);
  stateRef.current = state;
  const lastResult = useRef<ItemCheckResult | null>(null);
  const { watch } = state.itemCheck;

  useEffect(() => {
    void window.desktop?.setItemCheckWatch?.(watch);
  }, [watch]);

  useEffect(
    () =>
      window.desktop?.onItemText?.((text) => {
        const current = stateRef.current;
        const build = getSelectedBuild(current) ?? undefined;
        const progress = build ? current.progressByBuildId[build.id] : undefined;
        const result = checkItemText(text, { build, progress });
        if (!result) return;

        lastResult.current = result;
        void window.desktop!.showItemCheck(payloadOf(result, current.itemCheck));
      }),
    [],
  );

  useEffect(
    () =>
      window.desktop?.onShortcut((name) => {
        if (name !== "item-check-again" || !lastResult.current) return;
        void window.desktop!.showItemCheck(payloadOf(lastResult.current, stateRef.current.itemCheck));
      }),
    [],
  );

  return null;
}
