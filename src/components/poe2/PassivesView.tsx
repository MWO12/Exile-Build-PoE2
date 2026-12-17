import type { PobData, PobTreeSpec } from "@/domain/models";
import { sanitizePobInlineText } from "@/services/pob-display";
import { BUNDLED_TREE_VERSION, type PassiveEntry, type PassiveOverview, describeOrder, weaponSetName } from "@/services/pob2-view";
import { JewelList } from "@/components/poe2/GearView";
import { type NextPassiveInput, PassiveTree } from "@/components/poe2/PassiveTree";
import { PassiveStepControls } from "@/components/poe2/PassiveStepControls";
import type { PassivePlan, PlanProgress } from "@/services/passive-plan";
import { useAppStore } from "@/store/app-store";
import { NextPassiveCard } from "@/components/poe2/NextPassiveCard";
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

/** In which order to take the passives: each row is the way to the next passive worth naming. */
function OrderList({ spec }: { spec: PobTreeSpec }) {
  const { t } = useI18n();

  return describeOrder(spec).map(({ set, legs }) => (
    <section className="eb-area" key={set}>
      <h3>
        {t("passives.order")} <span>{set > 0 && t("weaponSet.only", { set: weaponSetName(set) })}</span>
      </h3>
      <p className="eb-meta">{t("passives.orderHint")}</p>
      <ol className="eb-order">
        {legs.map(({ from, to, name }) => (
          <li key={from}>
            <span className="eb-order-step">{from === to ? to : `${from}–${to}`}</span>
            {name ? <strong className="eb-name">{name}</strong> : <span>{t("passives.orderRest")}</span>}
          </li>
        ))}
      </ol>
    </section>
  ));
}

const displayVersion = (treeVersion: string) => treeVersion.replace("_", ".");

interface PassivesViewProps {
  spec: PobTreeSpec;
  overview: PassiveOverview;
  /** The loadout before this one. */
  previous?: PobTreeSpec;
  /** The build's passive plan and the player's steps in it (P8), for marking the next passive. */
  plan?: { pob: PobData; plan: PassivePlan; progress?: PlanProgress };
  /** Overlay: adds a small map section around the next passive. */
  condensed?: boolean;
}

export function PassivesView({ spec, overview, previous, plan, condensed = false }: PassivesViewProps) {
  const { t } = useI18n();
  const { state, actions } = useAppStore();
  const next: NextPassiveInput | undefined = plan && {
    ...plan,
    count: state.nextPassive.count,
    pulse: state.nextPassive.pulse,
    onPulseChange: (pulse) => actions.setNextPassiveSettings({ pulse }),
  };
  const { attributes } = overview;
  const facts: Array<[string, string | number]> = [[t("passives.points"), overview.points]];

  if (overview.weaponSetPoints > 0) facts.push([t("passives.perWeaponSet"), overview.weaponSetPoints]);
  if (overview.ascendancyPoints > 0) facts.push([t("passives.ascendancy"), overview.ascendancyPoints]);
  if (attributes) {
    facts.push([t("passives.attributes"), `${attributes.str} / ${attributes.dex} / ${attributes.int}`]);
    if (attributes.open) facts.push([t("passives.attributesOpen"), attributes.open]);
  }

  return (
    <section className="eb-section">
      <NextPassiveCard />
      {condensed && next && next.plan.tracks.length > 0 && (
        <section className="eb-area eb-next-map">
          <h3>{t("tree.markNext")}</h3>
          <PassiveTree compact next={next} previous={previous} spec={spec} />
        </section>
      )}

      <dl className="eb-facts">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <PassiveStepControls />

      {spec.treeVersion && spec.treeVersion !== BUNDLED_TREE_VERSION && (
        <p className="eb-hint">
          {t("passives.oldTree", {
            old: displayVersion(spec.treeVersion),
            current: displayVersion(BUNDLED_TREE_VERSION),
          })}{" "}
          {t("tree.gaps")} {overview.unknown > 0 && t("passives.unknown", { count: overview.unknown })}
        </p>
      )}

      {spec.treeVersion === BUNDLED_TREE_VERSION && overview.unknown > 0 && (
        <p className="eb-hint">{t("passives.unknownIds", { count: overview.unknown })}</p>
      )}

      {previous && (
        <p className="eb-meta">
          {t("passives.comparedTo", { title: sanitizePobInlineText(previous.title) })}{" "}
          {overview.removed.length > 0 && t("passives.removed", { names: overview.removed.join(", ") })}
        </p>
      )}

      <PassiveTree next={next} previous={previous} spec={spec} />

      <OrderList spec={spec} />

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
