import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { OverlayPanel } from "@/components/OverlayPanel";
import { NextPassiveCard } from "@/components/poe2/NextPassiveCard";
import { SearchTextsCard } from "@/components/poe2/SearchTexts";
import { ZoneCard, useZoneCard } from "@/components/poe2/ZoneCard";
import { useAppStore } from "@/store/app-store";
import {
  getBuildProgress,
  getCurrentStage,
  getPinnedItems,
  getSelectedBuild,
} from "@/store/selectors";
import { getActivePobTreeSpec } from "@/services/pob-selectors";
import { formatZone, useClientLog } from "@/services/client-log";
import { useI18n } from "@/i18n";

/** `.overlay-route` padding around the minibar, kept inside the collapsed window. */
const MINIBAR_GUTTER_PX = 6;

export function OverlayWindow() {
  const { state, actions } = useAppStore();
  const { t } = useI18n();
  const { status: clientLog } = useClientLog();
  const build = getSelectedBuild(state);
  const progress = build ? getBuildProgress(state, build.id) : undefined;
  const currentStage = build && progress ? getCurrentStage(build, progress) : undefined;
  const pinnedItems = build && progress ? getPinnedItems(build, progress) : [];
  const [minimized, setMinimized] = useState(false);
  const [showNextPassive, setShowNextPassive] = useState(false);
  const [copySignal, setCopySignal] = useState(0);
  const [showSearchTexts, setShowSearchTexts] = useState(false);
  const zoneCard = useZoneCard(clientLog?.area?.id, !!clientLog?.isFound);
  const minibarRef = useRef<HTMLDivElement>(null);
  // Read by the hotkey listener, which is registered once.
  const minimizedRef = useRef(minimized);
  minimizedRef.current = minimized;
  const zoneRef = useRef(zoneCard.toggle);
  zoneRef.current = zoneCard.toggle;
  const hasBuild = Boolean(build && progress && currentStage);
  // The minibar only exists with a build: losing it while collapsed must give the
  // empty state a full-size window again.
  const collapsed = minimized && hasBuild;
  // The loadout is only worth a word when there is more than one.
  const loadoutTitle = build?.pob && build.pob.treeSpecs.length > 1 ? getActivePobTreeSpec(build.pob)?.title : undefined;
  const treeLabel = [progress && `${t("level.short")} ${progress.playerLevel}`, loadoutTitle].filter(Boolean).join(" · ");

  // The window itself follows the minibar: a transparent leftover would still be
  // part of the window and keep catching clicks meant for the game. Measured in a
  // layout effect so the window resizes before the collapsed frame is painted.
  useLayoutEffect(() => {
    if (!window.desktop) return;

    if (!collapsed) {
      void window.desktop.setOverlayMinimized(null);
      return;
    }

    const rect = minibarRef.current!.getBoundingClientRect();
    void window.desktop.setOverlayMinimized({
      width: Math.ceil(rect.right + MINIBAR_GUTTER_PX),
      height: Math.ceil(rect.bottom + MINIBAR_GUTTER_PX),
    });
  }, [collapsed, build?.name, treeLabel]);

  useEffect(() => {
    document.body.dataset.view = "overlay";
  }, []);

  // P8: the card of the next passive comes and goes with its hotkey; copying its search text
  // (done by the main window) brings it up to show what was copied.
  useEffect(
    () =>
      window.desktop?.onShortcut((name, opened) => {
        // P10: the search texts come up on their hotkey (the main window copies the next one).
        // P11: the zone card toggles on its hotkey; a card nobody could see (hidden or collapsed overlay) is shown.
        if (name === "zone-card") {
          const unseen = opened || minimizedRef.current;
          setMinimized(false);
          zoneRef.current(unseen);
          return;
        }
        if (name === "copy-search-text") {
          setMinimized(false);
          setShowSearchTexts(true);
          return;
        }
        if (name !== "next-passive" && name !== "copy-passive-search") return;
        // A card the player could not see (hidden or minimized overlay) is shown, not toggled away.
        const unseen = opened || minimizedRef.current;
        setMinimized(false);
        setShowNextPassive((shown) => unseen || name === "copy-passive-search" || !shown);
        setCopySignal((count) => (name === "copy-passive-search" ? count + 1 : 0));
      }),
    [],
  );

  // Apply overlay opacity as CSS variable
  useEffect(() => {
    const alpha = (state.overlayOpacity / 100).toFixed(2);
    document.documentElement.style.setProperty("--overlay-opacity", alpha);
  }, [state.overlayOpacity]);

  if (!build || !progress || !currentStage) {
    return (
      <div className="overlay-route">
        <section className="overlay-empty">
          <span className="eyebrow">{t("header.appName")}</span>
          <h2>{t("overlay.noActivePoB")}</h2>
          <p>{t("overlay.importPrompt")}</p>
        </section>
      </div>
    );
  }

  if (collapsed) {
    return (
      <div className="overlay-route is-minimized">
        <div className="overlay-minibar" onClick={() => setMinimized(false)} ref={minibarRef}>
          <span className="minibar-name">{build.name}</span>
          <span className="minibar-sep">·</span>
          <span className="minibar-tree">{treeLabel}</span>
          <button
            className="minibar-expand"
            type="button"
            title={t("overlay.expand")}
            onClick={(e) => { e.stopPropagation(); setMinimized(false); }}
          >
            {/* chevron-up icon */}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 15 12 9 18 15" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="overlay-route">
      <OverlayPanel
        activeTab={state.activeTab}
        aside={
          (showNextPassive || showSearchTexts || zoneCard.visible) && (
            <>
              {showNextPassive && <NextPassiveCard copySignal={copySignal} onClose={() => setShowNextPassive(false)} />}
              {showSearchTexts && <SearchTextsCard onClose={() => setShowSearchTexts(false)} />}
              {zoneCard.visible && <ZoneCard area={clientLog?.area} onClose={zoneCard.hide} onHold={zoneCard.hold} />}
            </>
          )
        }
        build={build}
        currentStage={currentStage}
        onMinimize={() => setMinimized(true)}
        onSetPobTreeSpec={(specId) => actions.setPobTreeSpec(build.id, specId)}
        onSetPlayerLevel={(level) => actions.setPlayerLevel(build.id, level)}
        onSetTab={actions.setActiveTab}
        onToggleChecklist={(itemId) => actions.toggleChecklist(build.id, itemId)}
        onTogglePin={(itemId) => actions.togglePin(build.id, itemId)}
        pinnedItems={pinnedItems}
        progress={progress}
        variant="live"
        zone={formatZone(clientLog?.area)}
      />
    </div>
  );
}
