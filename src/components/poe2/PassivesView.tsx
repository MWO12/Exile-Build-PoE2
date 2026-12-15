import type { PobTreeSpec } from "@/domain/models";
import { sanitizePobInlineText } from "@/services/pob-display";
import { BUNDLED_TREE_VERSION, type PassiveEntry, type PassiveOverview, weaponSetName } from "@/services/pob2-view";
import { JewelList } from "@/components/poe2/GearView";
import { PassiveTree } from "@/components/poe2/PassiveTree";
import { useI18n } from "@/i18n";

export function PassiveList({ title, entries }: { title: string; entries: PassiveEntry[] }) {
  const { t } = useI18n();

  if (entries.length === 0) return null;

  return (
    <section className="eb-area">
      <h3>
        {title} <span>{entries.length}</span>
      </h3>
      <ul className="eb-passives">
        {entries.map((entry) => (
          <li key={entry.id}>
            <strong className="eb-name">{entry.name}</strong>
            {entry.isNew && <span className="eb-tag is-strong">{t("passives.new")}</span>}
            {entry.stats.map((line, index) => (
              <p key={index}>{line}</p>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

const displayVersion = (treeVersion: string) => treeVersion.replace("_", ".");

interface PassivesViewProps {
  spec: PobTreeSpec;
  overview: PassiveOverview;
  /** The loadout before this one. */
  previous?: PobTreeSpec;
}

export function PassivesView({ spec, overview, previous }: PassivesViewProps) {
  const { t } = useI18n();
  const { attributes } = overview;
  const facts: Array<[string, string | number]> = [[t("passives.points"), overview.points]];

  if (overview.weaponSetPoints > 0) facts.push([t("passives.perWeaponSet"), overview.weaponSetPoints]);
  if (overview.ascendancyPoints > 0) facts.push([t("passives.ascendancy"), overview.ascendancyPoints]);
  if (attributes) {
    facts.push([t("passives.attributes"), `${attributes.str} / ${attributes.dex} / ${attributes.int}`]);
  }

  return (
    <section className="eb-section">
      <dl className="eb-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {spec.treeVersion && spec.treeVersion !== BUNDLED_TREE_VERSION && (
        <p className="eb-hint">
          {t("passives.oldTree", {
            old: displayVersion(spec.treeVersion),
            current: displayVersion(BUNDLED_TREE_VERSION),
          })}{" "}
          {t("tree.gaps")} {overview.unknown > 0 && t("passives.unknown", { count: overview.unknown })}
        </p>
      )}

      {previous && (
        <p className="eb-meta">
          {t("passives.comparedTo", { title: sanitizePobInlineText(previous.title) })}{" "}
          {overview.removed.length > 0 && t("passives.removed", { names: overview.removed.join(", ") })}
        </p>
      )}

      <PassiveTree previous={previous} spec={spec} />

      <PassiveList entries={overview.keystones} title={t("passives.keystones")} />
      <PassiveList entries={overview.ascendancy} title={t("passives.ascendancy")} />
      <PassiveList entries={overview.notables} title={t("passives.notables")} />
      {overview.weaponSets.map(({ set, entries }) => (
        <PassiveList entries={entries} key={set} title={t("weaponSet.only", { set: weaponSetName(set) })} />
      ))}
      {spec.sockets && (
        <section className="eb-area eb-area--jewels">
          <h3>
            {t("gear.area.jewels")} <span>{spec.sockets.length}</span>
          </h3>
          <JewelList sockets={spec.sockets} />
        </section>
      )}
    </section>
  );
}
