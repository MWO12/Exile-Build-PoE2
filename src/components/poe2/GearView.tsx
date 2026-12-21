import type { PobItem, PobTreeSocket } from "@/domain/models";
import { parsePobItemDetailed, sanitizePobInlineText, sanitizePobNotes } from "@/services/pob-display";
import type { GearArea, GearOverview } from "@/services/pob2-view";
import { useI18n } from "@/i18n";
import type { TranslationKey } from "@/i18n/locales/en";

type Translate = ReturnType<typeof useI18n>["t"];

const SLOT_KEYS: Record<string, TranslationKey> = {
  Helmet: "slot.helmet",
  "Body Armour": "slot.body",
  Gloves: "slot.gloves",
  Boots: "slot.boots",
  Amulet: "slot.amulet",
  Ring: "slot.ring",
  Belt: "slot.belt",
  Flask: "slot.flask",
  Charm: "slot.charm",
  Jewel: "slot.jewel",
};

/** Slots without a translation (e.g. "Leg 1") keep PoB's name. */
export function slotLabel(slot: string, t: Translate) {
  const [, name = "", index = ""] = slot.match(/^(.+?)(?: (\d+))?(?: Swap)?$/) ?? [];

  if (name === "Weapon") return t(index === "2" ? "slot.offHand" : "slot.mainHand");

  const key = SLOT_KEYS[name];
  return key ? `${t(key)} ${index}`.trim() : slot;
}

/** Like slotLabel, but marks weapon swap slots, where both sets are listed together. */
export function slotLabelWithSwap(slot: string, t: Translate) {
  const label = slotLabel(slot, t);
  return slot.endsWith(" Swap") ? t("itemCheck.slotSwap", { slot: label }) : label;
}

function rarityClass(rarity = "") {
  const normalized = rarity.toLowerCase();
  return ["unique", "rare", "magic"].includes(normalized) ? `is-${normalized}` : "is-normal";
}

function itemNames(title = "", baseType = "") {
  const name = sanitizePobInlineText(title);
  const base = sanitizePobInlineText(baseType);

  if (!name || name === "New Item") return { name: base || name, base: "" };
  // Magic items carry the base in their name.
  return { name, base: name.includes(base) ? "" : base };
}

function ModList({ mods, className = "" }: { mods: Array<{ text: string; source?: string }>; className?: string }) {
  if (mods.length === 0) return null;

  return (
    <ul className={`eb-mods ${className}`}>
      {mods.map((mod, index) => (
        <li className={mod.source && `is-${mod.source}`} key={index}>
          {mod.text}
        </li>
      ))}
    </ul>
  );
}

function ItemBody({ item, note }: { item: PobItem; note?: string }) {
  const { t } = useI18n();
  const { propertyLines, mods } = parsePobItemDetailed(item.rawText);
  const isImplicit = (source: string) => source === "implicit" || source === "enchant";
  const fromRunes = mods.filter((mod) => mod.source === "rune");
  const runes = item.runes ?? [];
  const emptySockets = Math.max(0, (item.runeSockets ?? 0) - runes.length);

  return (
    <div className="eb-item-body">
      {propertyLines.length > 0 && <p className="eb-meta">{propertyLines.join(" · ")}</p>}
      <ModList className="is-implicit" mods={mods.filter((mod) => isImplicit(mod.source))} />
      <ModList mods={mods.filter((mod) => mod.source !== "rune" && !isImplicit(mod.source))} />
      {(runes.length > 0 || emptySockets > 0) && (
        <div className="eb-runes">
          <ul>
            {runes.map((rune, index) => (
              <li key={index}>{rune}</li>
            ))}
            {emptySockets > 0 && <li className="is-empty">{t("gear.emptySockets", { count: emptySockets })}</li>}
          </ul>
          {fromRunes.map((mod, index) => (
            <p key={index}>{mod.text}</p>
          ))}
        </div>
      )}
      {note && <p className="eb-note">{sanitizePobNotes(note)}</p>}
    </div>
  );
}

function ItemCard({ item, note, collapsed }: { item: PobItem; note?: string; collapsed: boolean }) {
  const { t } = useI18n();
  const { name, base } = itemNames(item.title, item.baseType);
  const details = [base, item.quality ? t("gear.quality", { value: item.quality }) : ""].filter(Boolean).join(" · ");
  const head = (
    <>
      <span className="eb-item-slot">{slotLabel(item.slot ?? "", t)}</span>
      <strong className="eb-name">{name}</strong>
      {details && <span className="eb-meta">{details}</span>}
    </>
  );

  if (collapsed) {
    return (
      <details className={`eb-item ${rarityClass(item.rarity)}`}>
        <summary className="eb-item-head">{head}</summary>
        <ItemBody item={item} note={note} />
      </details>
    );
  }

  return (
    <article className={`eb-item ${rarityClass(item.rarity)}`}>
      <header className="eb-item-head">{head}</header>
      <ItemBody item={item} note={note} />
    </article>
  );
}

/** Jewels socketed in the passive tree. */
export function JewelList({ sockets }: { sockets: PobTreeSocket[] }) {
  return (
    <div className="eb-items">
      {sockets.map((socket) => {
        const { name, base } = itemNames(socket.jewelName, socket.jewelBaseType);

        return (
          <article className={`eb-item ${rarityClass(socket.jewelRarity)}`} key={socket.nodeId}>
            <header className="eb-item-head">
              <strong className="eb-name">{name}</strong>
              {base && <span className="eb-meta">{base}</span>}
            </header>
            <div className="eb-item-body">
              <ModList mods={(socket.jewelMods ?? []).map((text) => ({ text }))} />
            </div>
          </article>
        );
      })}
    </div>
  );
}

const AREA_KEYS: Record<GearArea, TranslationKey> = {
  weapons1: "gear.area.weapons1",
  weapons2: "gear.area.weapons2",
  armour: "gear.area.armour",
  jewellery: "gear.area.jewellery",
  flasks: "gear.area.flasks",
  charms: "gear.area.charms",
  jewels: "gear.area.jewels",
  other: "gear.area.other",
};

interface GearViewProps {
  overview: GearOverview;
  setTitle?: string;
  condensed: boolean;
}

export function GearView({ overview, setTitle, condensed }: GearViewProps) {
  const { t } = useI18n();
  const { areas, notes, missing } = overview;
  const items = Object.values(areas).flat();
  const notesWithoutItem = Object.entries(notes).filter(([slot]) => !items.some((item) => item.slot === slot));

  const area = (key: GearArea) =>
    areas[key].length > 0 && (
      <section className={`eb-area eb-area--${key}`}>
        <h3>{t(AREA_KEYS[key])}</h3>
        <div className="eb-items">
          {areas[key].map((item) => (
            <ItemCard collapsed={condensed} item={item} key={item.id} note={notes[item.slot ?? ""]} />
          ))}
        </div>
      </section>
    );

  return (
    <section className="eb-section">
      {setTitle && <p className="eb-hint">{t("loadout.fromSet", { title: setTitle })}</p>}
      {items.length === 0 ? (
        <p className="eb-empty">{t("gear.emptySet")}</p>
      ) : (
        <>
          {missing.length > 0 && (
            <p className="eb-meta">
              {t("gear.missing", { slots: missing.map((slot) => slotLabel(slot, t)).join(", ") })}
            </p>
          )}
          <div className="eb-gear">
            <div className="eb-gear-column">
              {area("weapons1")}
              {area("weapons2")}
            </div>
            <div className="eb-gear-column">
              {area("armour")}
              {area("flasks")}
              {area("charms")}
            </div>
            {area("jewellery")}
          </div>
          {area("jewels")}
          {area("other")}
        </>
      )}
      {notesWithoutItem.map(([slot, note]) => (
        <p className="eb-note" key={slot}>
          <b>{slotLabel(slot, t)}:</b> {sanitizePobNotes(note)}
        </p>
      ))}
    </section>
  );
}
