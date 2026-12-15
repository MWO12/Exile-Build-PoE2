import type { PobGem } from "@/domain/models";
import { sanitizePobInlineText } from "@/services/pob-display";
import type { SkillOverview, SkillRow } from "@/services/pob2-view";
import { useI18n } from "@/i18n";
import type { TranslationKey } from "@/i18n/locales/en";

const ROMAN = ["", "I", "II", "III"];

const ATTRIBUTE_KEYS: Record<string, TranslationKey> = {
  red: "attribute.str",
  green: "attribute.dex",
  blue: "attribute.int",
};

/** Weapon sets carry roman numerals, as in the game. */
export function weaponSetName(set: number) {
  return ROMAN[set] ?? String(set);
}

function WeaponSetBadge({ set }: { set: number }) {
  const { t } = useI18n();

  return (
    <abbr className="eb-set" title={t("weaponSet.only", { set: weaponSetName(set) })}>
      {weaponSetName(set)}
    </abbr>
  );
}

/** Filled facet for skills, ring for supports; the colour is the gem's attribute. */
export function GemMark({ gem }: { gem: PobGem }) {
  const { t } = useI18n();
  const key = ATTRIBUTE_KEYS[gem.gemColor ?? ""];

  return (
    <svg
      className={`eb-gem eb-gem--${gem.gemColor ?? "white"}`}
      viewBox="0 0 16 16"
      role={key ? "img" : undefined}
      aria-hidden={key ? undefined : true}
    >
      {key && <title>{t(key)}</title>}
      {gem.isSupport ? (
        <circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" strokeWidth="2.5" />
      ) : (
        <>
          <path d="M8 1 14 5v6l-6 4-6-4V5Z" fill="currentColor" />
          <path d="M8 1 14 5 8 8 2 5Z" fill="#fff" opacity="0.28" />
        </>
      )}
    </svg>
  );
}

/** Supports have no levels in PoE2, so only skills show theirs (PoB writes 1 for supports). */
function gemDetails(gem: PobGem, levelLabel: string) {
  return [gem.level ? `${levelLabel} ${gem.level}` : "", gem.quality ? `+${gem.quality} %` : ""]
    .filter(Boolean)
    .join(" · ");
}

export function SkillEntry({ row }: { row: SkillRow }) {
  const { t } = useI18n();
  const { group, skills, supports, unused, isMain } = row;
  const label = sanitizePobInlineText(group.label);
  const notes = group.gems.filter((gem) => gem.note);
  // Authors label groups to explain them ("Attrition - buff for bosses").
  const showLabel = !group.gems.some((gem) => gem.name === label);
  const hasTags = isMain || !group.enabled || group.weaponSets || group.grantedBy;

  return (
    <li className={`eb-skill ${group.enabled ? "" : "is-off"}`}>
      <div className="eb-skill-head">
        {skills.map((gem, index) => (
          <div className={`eb-skill-name ${index > 0 ? "is-nested" : ""}`} key={gem.id}>
            <GemMark gem={gem} />
            <span>
              <strong className="eb-name">{sanitizePobInlineText(gem.name)}</strong>{" "}
              <span className="eb-meta">{gemDetails(gem, t("level.short"))}</span>
            </span>
          </div>
        ))}
        {showLabel && <p className="eb-skill-label">{label}</p>}
        {hasTags && (
          <div className="eb-tags">
            {isMain && <span className="eb-tag is-strong">{t("skills.main")}</span>}
            {group.weaponSets?.map((set) => <WeaponSetBadge key={set} set={set} />)}
            {!group.enabled && <span className="eb-tag">{t("skills.off")}</span>}
            {group.grantedBy && (
              <span className="eb-meta">{t("skills.grantedBy", { item: group.grantedBy.split(", ")[0] })}</span>
            )}
          </div>
        )}
      </div>

      <div className="eb-skill-body">
        {supports.length > 0 ? (
          <ul className="eb-supports">
            {supports.map((gem) => (
              <li key={gem.id}>
                <GemMark gem={gem} />
                <span>{sanitizePobInlineText(gem.name)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="eb-meta">{t("skills.noSupports")}</p>
        )}
        {unused.length > 0 && (
          <p className="eb-meta">
            {t("skills.unused", { names: unused.map((gem) => sanitizePobInlineText(gem.name)).join(", ") })}
          </p>
        )}
        {notes.map((gem) => (
          <p className="eb-note" key={gem.id}>
            <b>{sanitizePobInlineText(gem.name)}:</b> {sanitizePobInlineText(gem.note!)}
          </p>
        ))}
      </div>
    </li>
  );
}

export function SkillsView({ overview, setTitle }: { overview: SkillOverview; setTitle?: string }) {
  const { t } = useI18n();

  if (overview.rows.length === 0) {
    return <p className="eb-empty">{t("skills.empty")}</p>;
  }

  return (
    <section className="eb-section">
      {setTitle && <p className="eb-hint">{t("loadout.fromSet", { title: setTitle })}</p>}
      <ul className="eb-skills">
        {overview.rows.map((row) => (
          <SkillEntry key={row.group.id} row={row} />
        ))}
      </ul>
      {overview.automatic.length > 0 && (
        <p className="eb-meta">{t("skills.automatic", { names: overview.automatic.join(", ") })}</p>
      )}
    </section>
  );
}
