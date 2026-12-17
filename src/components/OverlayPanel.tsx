import type { ReactNode } from "react";
import { Build, BuildStage, BuildTab, UserProgress } from "@/domain/models";
import { BuildTabContent } from "@/components/BuildTabContent";
import { LevelStepper, LoadoutSwitch } from "@/components/poe2/BuildControls";
import { Poe2TabContent } from "@/components/poe2/Poe2TabContent";
import { getBuildTabs, isPoe2Build, resolveBuildTab } from "@/services/build-tabs";
import { formatBuildClass } from "@/services/pob-display";
import { useI18n } from "@/i18n";

type DecoratedChecklistItem = {
  id: string;
  text: string;
  type: string;
  required: boolean;
  stageTitle: string;
};

interface OverlayPanelProps {
  build: Build;
  progress: UserProgress;
  currentStage: BuildStage;
  activeTab: BuildTab;
  pinnedItems: DecoratedChecklistItem[];
  /** Where the player is, from the game's log; takes the place of the class, there is no room for both. */
  zone?: string;
  onSetTab?: (tab: BuildTab) => void;
  onSetPobTreeSpec?: (specId: string) => void;
  onSetPlayerLevel?: (level: number) => void;
  onMinimize?: () => void;
  onTogglePin?: (itemId: string) => void;
  onToggleChecklist?: (itemId: string) => void;
  variant?: "preview" | "live";
  /** Shown above the tabs, such as the card of the next passive (P8). */
  aside?: ReactNode;
}

export function OverlayPanel({
  build,
  progress,
  currentStage,
  activeTab: storedTab,
  pinnedItems,
  zone,
  onSetTab,
  onMinimize,
  onSetPobTreeSpec,
  onSetPlayerLevel,
  onTogglePin,
  onToggleChecklist,
  variant = "preview",
  aside,
}: OverlayPanelProps) {
  const { t } = useI18n();
  const activeTab = resolveBuildTab(build, storedTab);

  return (
    <section
      className={`overlay-panel is-expanded ${
        variant === "live" ? "is-live" : "is-preview"
      }`}
    >
      <header className="overlay-header">
        <div className="overlay-meta">
          <h2>{build.name}</h2>
          <p>{zone ?? formatBuildClass(build)}</p>
        </div>
        <LevelStepper level={progress.playerLevel} onChange={(level) => onSetPlayerLevel?.(level)} />
        {variant === "live" && onMinimize && (
          <button
            className="minibar-collapse"
            type="button"
            aria-label={t("overlay.minimize")}
            title={t("overlay.minimize")}
            onClick={onMinimize}
          >
            {/* chevron-down icon */}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        )}
      </header>

      <div className="overlay-body">
        {build.pob && <LoadoutSwitch onSelect={(specId) => onSetPobTreeSpec?.(specId)} pob={build.pob} />}
        {aside}
        <nav className="eb-tabs" aria-label={t("tabs.label")}>
          {getBuildTabs(build).map((tab) => (
            <button
              aria-current={activeTab === tab ? "page" : undefined}
              key={tab}
              onClick={() => onSetTab?.(tab)}
              type="button"
            >
              {t(tab === "tree" && isPoe2Build(build) ? "tab.passives" : `tab.${tab}`)}
            </button>
          ))}
        </nav>

        <div className="overlay-expanded-content" key={`${build.id}-${activeTab}`}>
          {build.pob && isPoe2Build(build) ? (
            <Poe2TabContent
              activeTab={activeTab}
              condensed
              currentStage={currentStage}
              notes={build.notes}
              onToggleChecklist={onToggleChecklist}
              onTogglePin={onTogglePin}
              pinnedItems={pinnedItems}
              pob={build.pob}
              progress={progress}
            />
          ) : (
            <BuildTabContent
              activeTab={activeTab}
              build={build}
              progress={progress}
              currentStage={currentStage}
              onSetPobTreeSpec={onSetPobTreeSpec}
              pinnedItems={pinnedItems}
              condensed
              onToggleChecklist={onToggleChecklist}
              onTogglePin={onTogglePin}
            />
          )}
        </div>
      </div>
    </section>
  );
}
