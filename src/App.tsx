import { useEffect } from "react";
import { AppStoreProvider, useAppStore } from "@/store/app-store";
import { I18nProvider } from "@/i18n";
import { useClientLog } from "@/services/client-log";
import { PassiveSearchHotkey } from "@/components/poe2/NextPassiveCard";
import { MainShell } from "@/views/MainShell";
import { OverlayWindow } from "@/views/OverlayWindow";

const isOverlayWindow = () => window.location.hash.includes("/overlay");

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
      <MainShell />
    </>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <AppStoreProvider>
        <ShortcutBridge />
        <RoutedApp />
      </AppStoreProvider>
    </I18nProvider>
  );
}
