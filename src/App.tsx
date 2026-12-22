import { useEffect } from "react";
import { AppStoreProvider, useAppStore } from "@/store/app-store";
import { I18nProvider } from "@/i18n";
import { useClientLog } from "@/services/client-log";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ItemCheckBridge } from "@/components/poe2/ItemCheckBridge";
import { PassiveSearchHotkey } from "@/components/poe2/NextPassiveCard";
import { SearchTextsHotkey } from "@/components/poe2/SearchTexts";
import { MainShell } from "@/views/MainShell";
import { ItemCheckWindow } from "@/views/ItemCheckWindow";
import { OverlayWindow } from "@/views/OverlayWindow";

const isOverlayWindow = () => window.location.hash.includes("/overlay");
/** P9: the popup of the item check. */
const isItemCheckWindow = () => window.location.hash.includes("/item-check");

function ShortcutBridge() {
  const { state, actions } = useAppStore();

  useEffect(() => {
    if (!window.desktop) {
      return;
    }

    return window.desktop.onShortcut((shortcut) => {
      const selectedBuildId = state.selectedBuildId;

      switch (shortcut) {
        case "next-tab":
          actions.cycleTab(1);
          break;
        case "prev-tab":
          actions.cycleTab(-1);
          break;
        case "mark-objective":
          if (selectedBuildId) {
            actions.markNextObjective(selectedBuildId);
          }
          break;
        case "toggle-pin":
          if (selectedBuildId) {
            actions.togglePinNextObjective(selectedBuildId);
          }
          break;
        case "adjust-level":
          if (selectedBuildId) {
            const progress = state.progressByBuildId[selectedBuildId];
            const nextLevel = (progress?.playerLevel ?? 1) + 1;
            actions.setPlayerLevel(selectedBuildId, nextLevel);
          }
          break;
        // Both windows get every shortcut; the main window alone counts, so a step counts once.
        case "passive-step-forward":
        case "passive-step-back":
          if (selectedBuildId && !isOverlayWindow()) {
            actions.stepPassive(selectedBuildId, "main", shortcut === "passive-step-forward" ? 1 : -1);
          }
          break;
      }
    });
  }, [actions, state.progressByBuildId, state.selectedBuildId]);

  return null;
}

/** Runs in the main window only, which stays loaded in the tray; the overlay follows through the store. */
function LevelTracker() {
  const { actions } = useAppStore();
  const { status } = useClientLog();

  useEffect(() => {
    if (!status) return;
    actions.syncCharacters(status.characters);
    actions.applyPassiveEvents(status.passiveEvents);
  }, [actions, status]);

  return null;
}

function RoutedApp() {
  return isOverlayWindow() ? (
    <OverlayWindow />
  ) : (
    <>
      <LevelTracker />
      <PassiveSearchHotkey />
      <SearchTextsHotkey />
      <ItemCheckBridge />
      <MainShell />
    </>
  );
}

function AppContent() {
  // The popup only shows what the main window sends; without the store it never writes app state.
  if (isItemCheckWindow()) {
    return (
      <I18nProvider>
        <ItemCheckWindow />
      </I18nProvider>
    );
  }

  return (
    <I18nProvider>
      <AppStoreProvider>
        <ShortcutBridge />
        <RoutedApp />
      </AppStoreProvider>
    </I18nProvider>
  );
}

export default function App() {
  // Outside the store: after a crash the store is gone and cannot write a deleted build back.
  return (
    <ErrorBoundary windowKind={isItemCheckWindow() ? "item-check" : isOverlayWindow() ? "overlay" : "main"}>
      <AppContent />
    </ErrorBoundary>
  );
}
