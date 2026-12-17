import type { BuildStage, PobItem, UserProgress } from "@/domain/models";
import type { PassiveOverview, SkillOverview, SkillRow } from "@/services/pob2-view";
import { sanitizePobInlineText } from "@/services/pob-display";
import { NoteSections } from "@/components/BuildTabContent";
import { PassiveList } from "@/components/poe2/PassivesView";
import { GemMark, SkillEntry } from "@/components/poe2/SkillsView";
import { slotLabel } from "@/components/poe2/GearView";
import { useI18n } from "@/i18n";

interface ChecklistProps {
  stage: BuildStage;
  progress: UserProgress;
  onToggle?: (itemId: string) => void;
  onTogglePin?: (itemId: string) => void;
}

function Checklist({ stage, progress, onToggle, onTogglePin }: ChecklistProps) {
  const { t } = useI18n();
  const done = new Set(progress.completedChecklistIds);
  const pinned = new Set(progress.pinnedItemIds);
  const next = stage.checklist.find((item) => !done.has(item.id));

  return (
    <section className="eb-area">
      <h3>
        {t("checklist.title")}{" "}
        <span>
          {t("checklist.progress", {
            done: stage.checklist.filter((item) => done.has(item.id)).length,
            total: stage.checklist.length,
          })}
        </span>
      </h3>
      <ul className="eb-checklist">
        {stage.checklist.map((item) => (
          <li className={item === next ? "is-next" : done.has(item.id) ? "is-done" : undefined} key={item.id}>
            <label>
              <input checked={done.has(item.id)} onChange={() => onToggle?.(item.id)} type="checkbox" />
              <span>{item.text}</span>
            </label>
            <button
              aria-label={t("checklist.pin", { text: item.text })}
              aria-pressed={pinned.has(item.id)}
              className="eb-pin"
              onClick={() => onTogglePin?.(item.id)}
              title={t(pinned.has(item.id) ? "checklist.unpinShort" : "checklist.pinShort")}
              type="button"
            >
              <svg aria-hidden="true" viewBox="0 0 16 16">
                <path d="M5.5 1.5h5l-.7 4.2 2.2 2.3v1.5H4V8l2.2-2.3ZM8 9.5V15" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface OverviewViewProps {
  skills: SkillOverview;
  passives?: PassiveOverview;
  uniques: PobItem[];
  notes: string;
  checklist: ChecklistProps;
}

export function OverviewView({ skills, passives, uniques, notes, checklist }: OverviewViewProps) {
  const { t } = useI18n();
  const main = skills.rows.find((row) => row.isMain);
  // In a meta gem the skill it holds says more than the meta gem itself.
  const shownSkill = (row: SkillRow) => row.skills.at(-1)?.name;
  const others = skills.rows.filter(
    (row, index, rows) =>
      row !== main &&
      row.group.enabled &&
      row.skills.length > 0 &&
      // Items can grant a skill that is socketed as well.
      rows.findIndex((other) => shownSkill(other) === shownSkill(row)) === index,
  );
  const keyPassives = [...(passives?.keystones ?? []), ...(passives?.ascendancy ?? [])];

  return (
    <div className="eb-overview">
      <div className="eb-section">
        {main && (
          <section className="eb-area">
            <h3>{t("skills.main")}</h3>
            <ul className="eb-skills">
              {/* The heading already says it is the main skill. */}
              <SkillEntry row={{ ...main, isMain: false }} />
            </ul>
          </section>
        )}
        <Checklist {...checklist} />
        <PassiveList entries={keyPassives} title={t("overview.keyPassives")} />
        {notes && (
          <section className="eb-area">
            <h3>{t("tab.notes")}</h3>
            <div className="eb-prose">
              <NoteSections limit={2} text={notes} />
            </div>
          </section>
        )}
      </div>

      <div className="eb-section">
        {others.length > 0 && (
          <section className="eb-area">
            <h3>{t(main ? "overview.otherSkills" : "tab.gems")}</h3>
            <ul className="eb-lines">
              {others.map((row) => {
                const gem = row.skills.at(-1)!;

                return (
                  <li key={row.group.id}>
                    <GemMark gem={gem} />
                    <span className="eb-name">{sanitizePobInlineText(gem.name)}</span>
                    {row.skills.length > 1 && (
                      <span className="eb-meta">{sanitizePobInlineText(row.skills[0].name)}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {uniques.length > 0 && (
          <section className="eb-area">
            <h3>{t("overview.uniques")}</h3>
            <ul className="eb-lines">
              {uniques.map((item) => (
                <li key={item.id}>
                  <span className="eb-name is-unique">{sanitizePobInlineText(item.title)}</span>
                  <span className="eb-meta">{slotLabel(item.slot ?? "", t)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
