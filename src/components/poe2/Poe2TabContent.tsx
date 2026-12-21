import { useMemo } from "react";
import type { BuildStage, BuildTab, PobData, UserProgress } from "@/domain/models";
import { NoteSections } from "@/components/BuildTabContent";
import { GearView, slotLabel } from "@/components/poe2/GearView";
import { ItemCheckPanel } from "@/components/poe2/ItemCheckPanel";
import { SearchTextsPanel } from "@/components/poe2/SearchTexts";
import { ZoneCardSettingsPanel } from "@/components/poe2/ZoneCard";
import { OverviewView } from "@/components/poe2/OverviewView";
import { PassivesView } from "@/components/poe2/PassivesView";
import { SkillsView } from "@/components/poe2/SkillsView";
import { buildPassivePlan } from "@/services/passive-plan";
import { sanitizePobInlineText } from "@/services/pob-display";
import { getActivePobItemSet, getActivePobSkillGroups, getActivePobTreeSpec } from "@/services/pob-selectors";
import { describeGear, describePassives, describeSkills, getPreviousTreeSpec } from "@/services/pob2-view";
import { useAppStore } from "@/store/app-store";
import { useI18n } from "@/i18n";

interface Poe2TabContentProps {
  activeTab: BuildTab;
  pob: PobData;
  notes: string;
  progress: UserProgress;
  currentStage: BuildStage;
  pinnedItems: Array<{ id: string; text: string }>;
  /** Overlay: items start collapsed. */
  condensed?: boolean;
  onToggleChecklist?: (itemId: string) => void;
  onTogglePin?: (itemId: string) => void;
}

/** The tabs of an imported PoE2 build. `BuildTabContent` stays the view for PoE1 challenges. */
export function Poe2TabContent({
  activeTab,
  pob,
  notes,
  progress,
  currentStage,
  pinnedItems,
  condensed = false,
  onToggleChecklist,
  onTogglePin,
}: Poe2TabContentProps) {
  const { t } = useI18n();
  const { state } = useAppStore();
  const build = state.builds.find((entry) => entry.id === progress.buildId);
  const view = useMemo(() => {
    const spec = getActivePobTreeSpec(pob);
    const previous = spec && getPreviousTreeSpec(pob, spec);
    const itemSet = getActivePobItemSet(pob);
    const groups = getActivePobSkillGroups(pob);

    return {
      spec,
      previous,
      itemSet,
      skillSetTitle: groups[0]?.setTitle,
      passives: spec && describePassives(spec, previous),
      skills: describeSkills(groups, pob.mainSkill),
      gear: describeGear(pob, itemSet),
    };
  }, [pob]);
  const plan = useMemo(() => buildPassivePlan(pob), [pob]);

  /** Sets are matched by title and authors mistype them, so say when a set has another name. */
  const deviatingTitle = (title?: string) =>
    title && view.spec && title !== view.spec.title ? sanitizePobInlineText(title) : undefined;

  switch (activeTab) {
    case "tree":
      return view.spec && view.passives ? (
        <PassivesView
          condensed={condensed}
          overview={view.passives}
          plan={{ pob, plan, progress: progress.passiveSteps }}
          previous={view.previous}
          spec={view.spec}
        />
      ) : (
        <p className="eb-empty">{t("passives.empty")}</p>
      );

    case "gems":
      return <SkillsView overview={view.skills} setTitle={deviatingTitle(view.skillSetTitle)} />;

    case "gear":
      return (
        <>
          <GearView condensed={condensed} overview={view.gear} setTitle={deviatingTitle(view.itemSet?.title)} />
          {/* P9: the stat priorities are edited in the main window; the overlay stays a view. */}
          {!condensed && build && <ItemCheckPanel build={build} progress={progress} />}
          {/* P10: search texts for stash and vendors; in the overlay they come on the hotkey. */}
          {!condensed && build && <SearchTextsPanel build={build} progress={progress} />}
          {/* P11: zone cards are settings of the app, not of the gear; they sit here beside the other hotkey panels. */}
          {!condensed && <ZoneCardSettingsPanel />}
        </>
      );

    case "notes": {
      // In planner files these are the stats to look for, which belong to the gear tab.
      const slotNotes = pob.origin === "planner" ? [] : Object.entries(view.gear.notes);
      const gemNotes = view.skills.rows.flatMap((row) => row.group.gems.filter((gem) => gem.note));

      return (
        <div className="eb-section">
          <section className="eb-area">
            <h3>{t("notes.buildNotes")}</h3>
            <div className="eb-prose">
              <NoteSections text={notes} />
            </div>
          </section>
          {(slotNotes.length > 0 || gemNotes.length > 0) && (
            <section className="eb-area">
              <h3>{t("notes.details")}</h3>
              {gemNotes.map((gem) => (
                <p className="eb-note" key={gem.id}>
                  <b>{sanitizePobInlineText(gem.name)}:</b> {sanitizePobInlineText(gem.note!)}
                </p>
              ))}
              {slotNotes.map(([slot, note]) => (
                <p className="eb-note" key={slot}>
                  <b>{slotLabel(slot, t)}:</b> {sanitizePobInlineText(note)}
                </p>
              ))}
            </section>
          )}
          {pinnedItems.length > 0 && (
            <section className="eb-area">
              <h3>{t("notes.pinnedItems")}</h3>
              <ul className="eb-lines">
                {pinnedItems.map((item) => (
                  <li key={item.id}>
                    <span>{item.text}</span>
                    <button className="eb-link" onClick={() => onTogglePin?.(item.id)} type="button">
                      {t("checklist.unpinShort")}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      );
    }

    default:
      return (
        <OverviewView
          checklist={{ stage: currentStage, progress, onToggle: onToggleChecklist, onTogglePin }}
          notes={notes}
          passives={view.passives}
          skills={view.skills}
          uniques={Object.values(view.gear.areas).flat().filter((item) => item.rarity?.toUpperCase() === "UNIQUE")}
        />
      );
  }
}
