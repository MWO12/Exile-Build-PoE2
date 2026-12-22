import {
  Build,
  BuildSourceType,
  BuildStage,
  BuildSummary,
  ChecklistItem,
  GearPriority,
  GemCategory,
  GemSetup,
  LabStep,
  PassiveMilestone,
  PobData,
  PobGem,
  PobItem,
  PobItemSet,
  PobSkillGroup,
  PobTreeSocket,
  PobTreeSpec,
  UserProgress,
} from "@/domain/models";
import { resolveSpecClass } from "@/domain/poe2-classes";
import { isPlannerSource, parsePlannerData } from "@/services/build-planner-import";
import { createChallengeBuild, rehydrateChallengeBuild } from "@/services/challenge/challenge-build";
import { parseChallengeCode } from "@/services/challenge/rng";
import { remoteErrorMessage } from "@/services/desktop-error";
import { isMetaLine, parsePobItemDetailed, sanitizePobInlineText, sanitizePobNotes } from "@/services/pob-display";
import {
  getActivePobItemSet,
  getActivePobMainSkill,
  getActivePobSkillGroups,
  getActivePobTreeSpec,
} from "@/services/pob-selectors";
import { findBaseInName, lookupGem } from "@/services/pob2-lookup";
import { t } from "@/i18n";

function getDesktopBridge() {
  if (!window.desktop?.resolvePobSource) {
    throw new Error(t("importer.desktopRequired"));
  }

  return window.desktop;
}

function parseXmlDocument(xml: string) {
  const document = new DOMParser().parseFromString(xml, "text/xml");

  if (document.getElementsByTagName("parsererror").length > 0) {
    throw new Error(t("importer.invalidXml"));
  }

  // PoE1 exports have the same structure under another root element. Importing one
  // would silently show PoE1 gems and items in a PoE2 tool.
  if (document.documentElement.tagName === "PathOfBuilding") {
    throw new Error(t("importer.poe1Build"));
  }

  return document;
}

function childElements(parent: Element, tagName: string) {
  return Array.from(parent.childNodes).filter(
    (node): node is Element =>
      node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === tagName,
  );
}

function firstElement(document: XMLDocument, tagName: string) {
  return document.getElementsByTagName(tagName)[0] ?? null;
}

function attribute(element: Element | null, name: string) {
  return element?.getAttribute(name)?.trim() || "";
}

function attributeNumber(element: Element | null, name: string) {
  const raw = attribute(element, name);

  if (!raw) {
    return undefined;
  }

  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function attributeBoolean(element: Element | null, name: string, fallback = true) {
  const raw = attribute(element, name).toLowerCase();

  if (!raw) {
    return fallback;
  }

  if (raw === "false" || raw === "0" || raw === "nil") {
    return false;
  }

  if (raw === "true" || raw === "1") {
    return true;
  }

  return fallback;
}

/** "ThornsPlayer" → "Thorns": effects without a gem carry only PoB's skill id. */
function formatSkillId(skillId: string) {
  return skillId
    .replace(/Player$/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
}

function parseNodeIds(raw: string) {
  return (raw.match(/\d+/g) ?? []).map(Number);
}

/** Extract item level, quality, corruption and rune sockets from PoB's raw item text. */
function parseItemMetadata(rawText: string) {
  let itemLevel: number | undefined;
  let quality: number | undefined;
  let runeSockets: number | undefined;
  let corrupted = false;
  const runes: string[] = [];

  for (const line of rawText.split(/\r?\n/)) {
    const trimmed = line.trim();
    const [, key, value] = trimmed.match(/^(Item Level|Quality|Sockets|Rune):\s*(.*)$/) ?? [];

    if (key === "Item Level") itemLevel = Number(value) || undefined;
    else if (key === "Quality") quality = parseInt(value, 10) || undefined;
    else if (key === "Sockets") runeSockets = value.split(/\s+/).filter(Boolean).length || undefined;
    else if (key === "Rune" && value !== "None") runes.push(value);
    else if (/^(?:Twice )?Corrupted$/.test(trimmed)) corrupted = true;
  }

  return { itemLevel, quality, corrupted, runeSockets, runes };
}

function extractLevelHint(title: string) {
  const match = title.match(/\b(?:level|lvl)\s*(\d{1,3})\b/i);

  if (!match) {
    return undefined;
  }

  const level = Number(match[1]);
  return Number.isFinite(level) ? level : undefined;
}

const NOTE_LINK_ONLY_PATTERN = /^(?:https?:\/\/|www\.)\S+$/i;
const NOTE_PROMO_PATTERN =
  /(discord|twitch|youtube|subscribe|like the video|channel|more content|questions|hit me on|build made by|guide by|follow me)/i;

function splitNoteSections(value: string) {
  return sanitizePobNotes(value)
    .split(/\n{2,}/)
    .map((section) =>
      section
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    )
    .filter((section) => section.length > 0);
}

function cleanNoteLine(value: string) {
  return sanitizePobInlineText(
    value
      .replace(/^[\s\-_=|~:•*]+/, "")
      .replace(/[\s\-_=|~:•*]+$/, ""),
  );
}

function inferActionType(text: string): ChecklistItem["type"] {
  const normalized = text.toLowerCase();

  if (/\b(trials?|ascend\w*|sekhemas?)\b/.test(normalized)) {
    return "trial";
  }

  if (/(gem|skill|aura|spirit|support)/.test(normalized)) {
    return "gem";
  }

  if (/(gear|item|weapon|helmet|helm|body|armour|gloves|boots|ring|belt|amulet|flask|charm|rune|jewel)/.test(normalized)) {
    return "gear";
  }

  if (/(nota|note|review|revisar|conferir)/.test(normalized)) {
    return "note";
  }

  return "quest";
}

type SnapshotAction = {
  text: string;
  type: ChecklistItem["type"];
  required?: boolean;
  /** Set on entries that describe the selected loadout. */
  loadoutPart?: "tree" | "skill" | "gear";
};

function createActionFromNoteSection(lines: string[]): SnapshotAction | undefined {
  const cleanedLines = lines
    .map((line) => cleanNoteLine(line))
    .filter(Boolean)
    .filter((line) => !NOTE_LINK_ONLY_PATTERN.test(line));

  if (cleanedLines.length === 0) {
    return undefined;
  }

  const joined = cleanedLines.join(" ");
  const lead = cleanedLines[0];

  if (NOTE_PROMO_PATTERN.test(joined) || /^(discord|twitch|youtube)$/i.test(lead)) {
    return undefined;
  }

  const trialMatch = lead.match(/^(trials?|ascendancy|ascension)\s*[-:]\s*(.+)$/i);
  if (trialMatch) {
    return { text: t("importer.doTrial", { name: cleanNoteLine(trialMatch[2]) }), type: "trial" };
  }

  const detailLine = cleanedLines.find((line, index) => index > 0 && !NOTE_PROMO_PATTERN.test(line));
  if (detailLine && detailLine.length <= 120) {
    return { text: detailLine, type: inferActionType(detailLine) };
  }

  if (lead.length > 120 || /^tips?$/i.test(lead)) {
    return undefined;
  }

  if (/^(?:a\d|act\b|level\b|lvl\b|early maps|yellow maps|red maps|endgame)/i.test(lead)) {
    return { text: t("importer.followSetup", { name: lead }), type: "quest" };
  }

  return { text: lead, type: inferActionType(lead) };
}

function dedupeSnapshotActions<T extends SnapshotAction>(actions: T[]) {
  const seen = new Set<string>();

  return actions.filter((action) => {
    const key = sanitizePobInlineText(action.text).toLowerCase();

    if (!key || seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

/**
 * Title worth showing for a tree or item set. A build with a single one that PoB2 calls
 * "Default" has no named loadouts, and "Follow tree Default" tells the player nothing.
 */
function namedTitle(sets: Array<{ title: string }>, active: { title: string } | undefined) {
  const title = sanitizePobInlineText(active?.title ?? "");

  return sets.length === 1 && title === "Default" ? undefined : title || undefined;
}

/**
 * Checklist entries of the selected loadout. Progress is stored by `checkId`, so with several
 * loadouts the entries about one carry its spec id, and the others keep their position from
 * before deduplication, which is the same in every loadout.
 */
function createSnapshotActions(pob: PobData) {
  const activeSpec = getActivePobTreeSpec(pob);
  const mainSkill = getActivePobMainSkill(pob);
  // Planner files come with a description of the build, not with steps to tick off.
  const isPlanner = pob.origin === "planner";
  const noteActions = dedupeSnapshotActions(
    splitNoteSections(isPlanner ? "" : pob.notes)
      .map((section) => createActionFromNoteSection(section))
      .filter((action): action is SnapshotAction => Boolean(action)),
  );
  const treeTitle = namedTitle(pob.treeSpecs, activeSpec);
  const itemSetTitle = namedTitle(pob.itemSets, getActivePobItemSet(pob));
  const fallbackActions: SnapshotAction[] = [
    ...(activeSpec
      ? [{ text: treeTitle ? t("importer.followTree", { name: treeTitle }) : t("importer.followPassiveTree"), type: "quest" as const, loadoutPart: "tree" as const }]
      : [{ text: t("importer.checkImportedTree"), type: "quest" as const, loadoutPart: "tree" as const }]),
    ...(mainSkill
      ? [{ text: t("importer.setupMainSkill", { name: sanitizePobInlineText(mainSkill) }), type: "gem" as const, loadoutPart: "skill" as const }]
      : [{ text: t("importer.checkActiveSkillSet"), type: "gem" as const, loadoutPart: "skill" as const }]),
    ...(itemSetTitle
      ? [{ text: t("importer.reviewGear", { name: itemSetTitle }), type: "gear" as const, loadoutPart: "gear" as const }]
      : [{ text: t("importer.checkImportedGear"), type: "gear" as const, loadoutPart: "gear" as const }]),
    ...(pob.notes && !isPlanner
      ? [{ text: t("importer.openPobNotes"), type: "note" as const, required: false }]
      : []),
  ];

  const actions = [...noteActions, ...fallbackActions];

  if (!activeSpec || pob.treeSpecs.length <= 1) {
    return dedupeSnapshotActions(actions).map((action, index) => ({ ...action, checkId: String(index + 1) }));
  }

  return dedupeSnapshotActions(
    actions.map((action, index) => ({
      ...action,
      checkId: action.loadoutPart ? `spec-${activeSpec.id}-${action.loadoutPart}` : String(index + 1),
    })),
  );
}

function parseItemHeader(rawText: string) {
  const lines = rawText
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const rarity = lines[0]?.startsWith("Rarity:") ? lines[0].replace("Rarity:", "").trim() : undefined;
  const contentLines = rarity ? lines.slice(1) : lines;

  // Separate header names from metadata/stats — stop at first metadata/stat/separator line
  const headerLines: string[] = [];
  for (const line of contentLines) {
    // Strip PoB tags before checking
    const clean = line.replace(/\{[^}]+\}/g, "").replace(/\^(?:x[0-9a-fA-F]{6}|[0-9])/g, "").trim();
    if (!clean) continue;
    if (isMetaLine(clean)) break;
    // Lines with ":" are usually stats/metadata (e.g. "Physical Damage: 10-20")
    // Exception: item names can have ":" but those are the first 1-2 lines max
    if (headerLines.length >= 2) break;
    if (clean.includes(":") && headerLines.length > 0) break;
    headerLines.push(clean);
  }

  const title = headerLines[0] ?? t("importer.importedItem");

  // Normal and magic items have a single name line that contains the base.
  if (rarity === "NORMAL" || rarity === "MAGIC") {
    const base = findBaseInName(title);
    return { title, baseType: base === title ? undefined : base, rarity };
  }

  return { title, baseType: headerLines[1], rarity };
}

function specClass(spec: Element | null) {
  return resolveSpecClass({
    treeVersion: attribute(spec, "treeVersion"),
    classId: attribute(spec, "classId"),
    classInternalId: attribute(spec, "classInternalId"),
    ascendClassId: attribute(spec, "ascendClassId"),
    ascendancyInternalId: spec?.getAttribute("ascendancyInternalId")?.trim(),
  });
}

function inferClassName(buildElement: Element | null, activeTreeSpec: Element | null) {
  return attribute(buildElement, "className") || specClass(activeTreeSpec).className || t("importer.unknownClass");
}

/** Empty string when the character has not ascended yet; PoB2 writes "None" then. */
function inferAscendancy(buildElement: Element | null, activeTreeSpec: Element | null) {
  const explicit = attribute(buildElement, "ascendClassName");

  if (explicit) {
    return explicit === "None" ? "" : explicit;
  }

  return specClass(activeTreeSpec).ascendancy ?? t("importer.unknownAscendancy");
}

function resolveBuildName(buildElement: Element | null, className: string, ascendancy: string, mainSkill?: string) {
  return attribute(buildElement, "title") || [className, ascendancy, mainSkill].filter(Boolean).join(" ");
}

/** The skill a group is about: PoB2's `mainActiveSkill` counts the active skills in the group. */
function primaryGemOf(gems: PobGem[], mainActiveSkill = 1) {
  const actives = gems.filter((gem) => !gem.isSupport);
  const enabled = actives.filter((gem) => gem.enabled);

  return enabled[mainActiveSkill - 1] ?? enabled[0] ?? actives[0];
}

/**
 * PoB2 shows an untitled set as "Default". Trees, item sets and skill sets are matched
 * by title, so the first untitled one of each kind must get the same name.
 */
function setTitles(elements: Element[], fallback: string) {
  let defaultUsed = elements.some((element) => attribute(element, "title") === "Default");

  return elements.map((element, index) => {
    const title = attribute(element, "title");

    if (title || defaultUsed) {
      return title || `${fallback} ${index + 1}`;
    }

    defaultUsed = true;
    return "Default";
  });
}

function gemCategoryFromGroup(group: PobSkillGroup, mainSkill?: string): GemCategory {
  const slot = (group.slot ?? "").toLowerCase();
  const label = group.label.toLowerCase();

  if (mainSkill && primaryGemOf(group.gems)?.name === mainSkill) {
    return "main";
  }

  if (slot.includes("boots") || slot.includes("gloves") || label.includes("dash") || label.includes("flame dash")) {
    return "movement";
  }

  if (label.includes("aura") || label.includes("herald") || label.includes("banner")) {
    return "aura";
  }

  return "utility";
}

function stagePassive(stageId: string, index: number, targetName: string, pointsRequired: number, instructions: string): PassiveMilestone {
  return {
    id: `${stageId}-passive-${index}`,
    targetName,
    pointsRequired,
    instructions,
  };
}

function stageGem(
  stageId: string,
  index: number,
  category: GemCategory,
  mainGem: string,
  supportGems: string[],
  optionalGems: string[],
  notes: string,
): GemSetup {
  return {
    id: `${stageId}-gem-${index}`,
    stageId,
    category,
    mainGem,
    supportGems,
    optionalGems,
    notes,
  };
}

function stageGear(
  stageId: string,
  index: number,
  slot: string,
  requiredStats: string[],
  preferredStats: string[],
  uniqueSuggestion: string | undefined,
  notes: string,
): GearPriority {
  return {
    id: `${stageId}-gear-${index}`,
    slot,
    requiredStats,
    preferredStats,
    uniqueSuggestion,
    notes,
  };
}

function stageChecklist(
  stageId: string,
  checkId: string,
  text: string,
  type: ChecklistItem["type"],
  required = true,
): ChecklistItem {
  return {
    id: `${stageId}-check-${checkId}`,
    text,
    type,
    required,
  };
}

/** `random` builds never reach the desktop bridge — they carry a seed, not a PoB source. */
type PobSourceType = Exclude<BuildSourceType, "random">;

async function resolvePobXml(sourceType: PobSourceType, sourceValue: string) {
  const trimmed = sourceValue.trim();

  if ((sourceType === "file" || sourceType === "code") && trimmed.startsWith("<")) {
    return trimmed;
  }

  const desktop = getDesktopBridge();

  try {
    return await desktop.resolvePobSource(sourceType, sourceValue);
  } catch (error) {
    throw new Error(remoteErrorMessage(error), { cause: error });
  }
}

function parsePobData(xml: string): {
  name: string;
  className: string;
  ascendancy: string;
  notes: string;
  pob: PobData;
} {
  const document = parseXmlDocument(xml);
  const buildElement = firstElement(document, "Build");
  const treeElement = firstElement(document, "Tree");
  const skillsElement = firstElement(document, "Skills");
  const itemsElement = firstElement(document, "Items");
  const notesElement = firstElement(document, "Notes");

  const activeTreeSpecId = attribute(treeElement, "activeSpec");
  const treeSpecElements = treeElement ? childElements(treeElement, "Spec") : [];
  // PoB2 specs have no id: `activeSpec` is the 1-based position.
  const activeTreeSpecElement =
    treeSpecElements[Number(activeTreeSpecId) - 1] ?? treeSpecElements[0] ?? null;

  const className = inferClassName(buildElement, activeTreeSpecElement);
  const ascendancy = inferAscendancy(buildElement, activeTreeSpecElement);

  const treeTitles = setTitles(treeSpecElements, "Tree");
  const treeSpecs: PobTreeSpec[] = treeSpecElements.map((spec, index) => {
    const id = String(index + 1);
    const title = treeTitles[index];

    const url = childElements(spec, "URL")[0]?.textContent?.trim() || undefined;

    const socketsContainer = childElements(spec, "Sockets")[0];
    const socketElements = socketsContainer ? childElements(socketsContainer, "Socket") : [];
    const sockets: PobTreeSocket[] = socketElements
      .map((sock) => ({
        nodeId: Number(attribute(sock, "nodeId")),
        itemId: attribute(sock, "itemId"),
      }))
      .filter((s) => s.nodeId > 0 && Number(s.itemId) > 0);

    // <WeaponSet1 nodes="..."/>, <WeaponSet2/>, ... list the passives bound to one set.
    const weaponSetNodes: Record<string, number[]> = {};
    for (const child of Array.from(spec.children)) {
      const set = child.tagName.match(/^WeaponSet(\d)$/)?.[1];
      const nodes = set ? parseNodeIds(attribute(child, "nodes")) : [];
      if (set && nodes.length > 0) weaponSetNodes[set] = nodes;
    }

    const overrides = childElements(spec, "Overrides")[0];
    const attributeOverride = overrides ? childElements(overrides, "AttributeOverride")[0] : undefined;
    const variantNodes = Object.fromEntries(
      (overrides ? childElements(overrides, "VariantOverride") : []).map((variant) => [
        attribute(variant, "nodeId"),
        Number(attribute(variant, "effectId")),
      ]),
    );

    return {
      id,
      title,
      levelHint: extractLevelHint(title),
      treeVersion: attribute(spec, "treeVersion") || undefined,
      url,
      sockets: sockets.length > 0 ? sockets : undefined,
      ...specClass(spec),
      nodes: parseNodeIds(attribute(spec, "nodes")),
      weaponSetNodes: Object.keys(weaponSetNodes).length > 0 ? weaponSetNodes : undefined,
      attributeNodes: attributeOverride
        ? {
            str: parseNodeIds(attribute(attributeOverride, "strNodes")),
            dex: parseNodeIds(attribute(attributeOverride, "dexNodes")),
            int: parseNodeIds(attribute(attributeOverride, "intNodes")),
          }
        : undefined,
      variantNodes: Object.keys(variantNodes).length > 0 ? variantNodes : undefined,
      isActive: id === activeTreeSpecId || (!activeTreeSpecId && index === 0),
    };
  });

  const skillSetElements = skillsElement ? childElements(skillsElement, "SkillSet") : [];
  const activeSkillSetId =
    attribute(skillsElement, "activeSkillSet") || attribute(skillSetElements[0] ?? null, "id") || "1";
  const skillSetTitles = setTitles(skillSetElements, "Skill Set");
  const mainSocketGroup = attributeNumber(buildElement, "mainSocketGroup") ?? 1;
  const skillGroups: PobSkillGroup[] = [];
  let mainSkill: string | undefined;

  skillSetElements.forEach((skillSet, setIndex) => {
    const setId = attribute(skillSet, "id") || String(setIndex + 1);
    const setTitle = skillSetTitles[setIndex];
    const isSelected = setId === activeSkillSetId;
    // PoB2 also saves groups the user deleted, so that an item does not add them again.
    const skillElements = childElements(skillSet, "Skill").filter((skill) => attribute(skill, "removed") !== "true");

    skillElements.forEach((skill, groupIndex) => {
      const gems: PobGem[] = childElements(skill, "Gem").map((gem, gemIndex) => {
        const skillId = attribute(gem, "skillId");
        const gemId = attribute(gem, "gemId");
        const name =
          attribute(gem, "nameSpec") ||
          formatSkillId(skillId) ||
          t("importer.importedGem");
        const info = lookupGem(skillId, gemId, name);

        return {
          id: `${setId}-${groupIndex + 1}-${gemIndex + 1}`,
          name,
          rawName: skillId || name,
          level: attributeNumber(gem, "level"),
          quality: attributeNumber(gem, "quality"),
          enabled: attributeBoolean(gem, "enabled"),
          isSupport: info.isSupport || undefined,
          isMeta: info.isMeta || undefined,
          gemId: gemId || undefined,
          corrupted: attributeBoolean(gem, "corrupted", false) || undefined,
          note: attribute(gem, "note") || undefined,
          gemColor: info.color,
        };
      });

      const primaryGem = primaryGemOf(gems, attributeNumber(skill, "mainActiveSkill"));
      const label =
        attribute(skill, "label") ||
        primaryGem?.name ||
        gems[0]?.name ||
        t("importer.group", { index: groupIndex + 1 });

      // `mainSocketGroup` counts every group of the active set, empty ones included. Removed
      // groups are not counted: PoB2 keeps them in a list of their own and saves them last.
      if (isSelected && groupIndex === mainSocketGroup - 1) {
        mainSkill = primaryGem?.name;
      }

      // Authors use empty groups as headings ("=== Auras ==="); there is nothing to show.
      if (gems.length === 0) {
        return;
      }

      // Older exports lack `set3`, the oldest all three: absent means the set did not exist yet.
      const knownSets = [1, 2, 3].filter((set) => attribute(skill, `set${set}`));
      const weaponSets = knownSets.filter((set) => attributeBoolean(skill, `set${set}`));

      skillGroups.push({
        id: `${setId}-${groupIndex + 1}`,
        setId,
        setTitle,
        label,
        slot: attribute(skill, "slot") || undefined,
        grantedBy: attribute(skill, "source").match(/^Item:\d+:(.+)$/)?.[1],
        weaponSets: weaponSets.length < knownSets.length ? weaponSets : undefined,
        enabled: attributeBoolean(skill, "enabled"),
        isSelected,
        gems,
      });
    });
  });

  mainSkill ??= skillGroups
    .filter((group) => group.isSelected && group.enabled)
    .map((group) => primaryGemOf(group.gems)?.name)
    .find(Boolean);

  const activeItemSetId =
    attribute(itemsElement, "activeItemSet") || attribute(buildElement, "activeItemSet");
  const itemElements = itemsElement ? childElements(itemsElement, "Item") : [];
  const rawItemsById = new Map<string, string>();

  itemElements.forEach((item, index) => {
    const id = attribute(item, "id") || String(index + 1);
    rawItemsById.set(id, (item.textContent ?? "").trim());
  });

  const itemSetElements = itemsElement ? childElements(itemsElement, "ItemSet") : [];
  const itemSetTitles = setTitles(itemSetElements, "Item Set");
  const itemSets: PobItemSet[] = itemSetElements.map((itemSet, index) => {
    const id = attribute(itemSet, "id") || String(index + 1);
    const title = itemSetTitles[index];

    return {
      id,
      title,
      isActive: id === activeItemSetId || (!activeItemSetId && index === 0),
      slots: childElements(itemSet, "Slot").map((slot) => ({
        name: attribute(slot, "name") || "Slot",
        itemId: Number(attribute(slot, "itemId")) > 0 ? attribute(slot, "itemId") : undefined,
        note: attribute(slot, "note") || undefined,
      })),
    };
  });

  const items: PobItem[] = itemSets.flatMap((itemSet) =>
    itemSet.slots
      .filter((slot) => slot.itemId && rawItemsById.has(slot.itemId))
      .map((slot) => {
        const rawText = rawItemsById.get(slot.itemId!) ?? "";
        const parsed = parseItemHeader(rawText);
        const meta = parseItemMetadata(rawText);

        return {
          id: `${itemSet.id}-${slot.name}`,
          setId: itemSet.id,
          setTitle: itemSet.title,
          slot: slot.name,
          title: parsed.title,
          baseType: parsed.baseType,
          rarity: parsed.rarity,
          rawText,
          itemLevel: meta.itemLevel,
          quality: meta.quality,
          corrupted: meta.corrupted || undefined,
          runeSockets: meta.runeSockets,
          runes: meta.runes.length > 0 ? meta.runes : undefined,
        };
      }),
  );

  // Backfill jewel names and mods into tree spec sockets now that rawItemsById is available
  for (const spec of treeSpecs) {
    if (!spec.sockets) continue;
    for (const sock of spec.sockets) {
      const rawText = rawItemsById.get(sock.itemId);
      if (rawText) {
        const parsed = parseItemHeader(rawText);
        sock.jewelName = parsed.title;
        sock.jewelBaseType = parsed.baseType;
        sock.jewelRarity = parsed.rarity;
        sock.jewelMods = parsePobItemDetailed(rawText).mods.map((mod) => mod.text);
      }
    }
  }

  const notes = sanitizePobNotes(notesElement?.textContent ?? "");

  const pob: PobData = {
    level: attributeNumber(buildElement, "level") ?? 1,
    activeTreeSpecId: treeSpecs.find((spec) => spec.isActive)?.id,
    activeItemSetId: itemSets.find((itemSet) => itemSet.isActive)?.id,
    activeSkillSetId: skillGroups.find((group) => group.isSelected)?.setId ?? skillGroups[0]?.setId,
    mainSkill,
    treeSpecs,
    skillGroups,
    itemSets,
    items,
    notes,
  };

  return {
    name: resolveBuildName(buildElement, className, ascendancy, mainSkill),
    className,
    ascendancy,
    notes,
    pob,
  };
}

function createSummary(pob: PobData): BuildSummary {
  const itemSetTitle = namedTitle(pob.itemSets, getActivePobItemSet(pob));
  const mainSkill = getActivePobMainSkill(pob);
  const firstAction = createSnapshotActions(pob)[0]?.text;

  return {
    tagline: t("importer.tagline", {
      treeSpecs: pob.treeSpecs.length,
      skillGroups: pob.skillGroups.length,
      items: pob.items.length,
    }),
    playstyle: mainSkill
      ? t("importer.mainSkillPlaystyle", { name: sanitizePobInlineText(mainSkill) })
      : t("importer.exactImport"),
    nextUpgrade:
      firstAction ||
      (itemSetTitle
        ? t("importer.reviewGearSet", { name: itemSetTitle })
        : t("importer.reviewPobNotes")),
    warningCards: [],
  };
}

function createSnapshotStage(buildId: string, name: string, pob: PobData): BuildStage {
  const activeSpec = getActivePobTreeSpec(pob);
  const itemSetTitle = namedTitle(pob.itemSets, getActivePobItemSet(pob));
  const mainSkill = getActivePobMainSkill(pob);
  const stageTitle = activeSpec
    ? namedTitle(pob.treeSpecs, activeSpec) ?? t("importer.wholeBuild")
    : t("importer.snapshotImported");
  const snapshotActions = createSnapshotActions(pob);
  const snapshotNotes =
    pob.notes
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 3);
  const stageId = `${buildId}-stage-1`;

  return {
    id: stageId,
    buildId,
    order: 1,
    label: "PoB Snapshot",
    levelMin: 1,
    levelMax: 100,
    title: stageTitle,
    summary:
      snapshotActions[0]?.text ||
      t("importer.snapshotSummary", {
        mainSkill: mainSkill ? ` · ${sanitizePobInlineText(mainSkill)}` : "",
        itemSet: itemSetTitle ? ` · ${itemSetTitle}` : "",
      }),
    passives:
      pob.treeSpecs.length > 0
        ? pob.treeSpecs.map((spec, index) =>
            stagePassive(
              stageId,
              index + 1,
              namedTitle(pob.treeSpecs, spec) ?? stageTitle,
              spec.levelHint ?? 0,
              spec.url ? t("importer.treeUrl", { url: spec.url }) : t("importer.treeSpecImported"),
            ),
          )
        : [stagePassive(stageId, 1, name, pob.level, t("importer.buildImported"))],
    gems: getActivePobSkillGroups(pob).slice(0, 4).map((group, index) => {
      const gems = group.gems.filter((gem) => gem.enabled);
      const primaryGem = gems[0]?.name || group.label;

      return stageGem(
        stageId,
        index + 1,
        gemCategoryFromGroup(group, mainSkill),
        primaryGem,
        gems.slice(1, 4).map((gem) => gem.name),
        group.gems.filter((gem) => !gem.enabled).slice(0, 2).map((gem) => gem.name),
        `${group.setTitle}${group.slot ? ` · ${group.slot}` : ""}`,
      );
    }),
    gear: pob.items.slice(0, 8).map((item, index) =>
      stageGear(
        stageId,
        index + 1,
        item.slot || "Item",
        [item.title],
        item.baseType ? [item.baseType] : [],
        item.rarity,
        item.rawText || `${item.title}${item.baseType ? ` · ${item.baseType}` : ""}`,
      ),
    ),
    checklist: snapshotActions.map((action) =>
      stageChecklist(
        stageId,
        action.checkId,
        action.text,
        action.type,
        action.required ?? true,
      ),
    ),
    notes:
      snapshotNotes.length > 0
        ? snapshotNotes
        : [t("importer.snapshotGenerated")],
  };
}

function createCharacterCards(buildId: string, ascendancy: string, pob: PobData): LabStep[] {
  const cards: Array<[string, string, string]> = [];

  const loadoutAscendancy = getActivePobTreeSpec(pob)?.ascendancy ?? ascendancy;

  cards.push(["Ascendancy", loadoutAscendancy || t("importer.noAscendancy"), t("importer.ascendancyImported")]);

  const itemSetTitle = namedTitle(pob.itemSets, getActivePobItemSet(pob));
  if (itemSetTitle) {
    cards.push(["Item Set", itemSetTitle, t("importer.activeSetImported")]);
  }

  return cards.map(([title, ascendancyChoice, notes], index) => ({
    id: `${buildId}-character-${index + 1}`,
    order: index + 1,
    title,
    levelHint: index === 0 ? `Lvl ${pob.level}` : "PoB",
    ascendancyChoice,
    notes,
  }));
}

/**
 * Patch names, not league names: one tree version can span several leagues (0_5 ran
 * Runes of Aldur and Forbidden Rites).
 */
export const TREE_VERSION_TO_LEAGUE: Record<string, string> = {
  "1_0": "1.0 Conquerors of Wraeclast",
  "0_5": "0.5 Return of the Ancients",
  "0_4": "0.4 The Last of the Druids",
  "0_3": "0.3 The Third Edict",
  "0_2": "0.2 Dawn of the Hunt",
  "0_1": "0.1 Early Access",
};

/** The version is imported text: "__proto__" must not find `Object.prototype`. */
function leagueOf(spec: PobTreeSpec | undefined): string | undefined {
  const version = spec?.treeVersion;
  return version && Object.hasOwn(TREE_VERSION_TO_LEAGUE, version) ? TREE_VERSION_TO_LEAGUE[version] : undefined;
}

function detectLeague(pob: PobData): string | undefined {
  const activeSpec = pob.treeSpecs.find((s) => s.isActive) ?? pob.treeSpecs[0];
  // Fallback: try all specs
  return leagueOf(activeSpec) ?? pob.treeSpecs.map(leagueOf).find(Boolean);
}

export async function createImportedBuild(sourceType: BuildSourceType, sourceValue: string): Promise<Build> {
  // Re-importing a challenge means re-rolling the same seed, which by construction
  // reproduces it exactly (src/services/challenge/README.md, M4).
  if (sourceType === "random") {
    const parsed = parseChallengeCode(sourceValue);

    if (!parsed) {
      throw new Error(t("challenge.invalidCode", { code: sourceValue }));
    }

    return createChallengeBuild(parsed.difficulty, parsed.seed);
  }

  const { name, className, ascendancy, notes, pob } = isPlannerSource(sourceValue)
    ? parsePlannerData(sourceValue)
    : parsePobData(await resolvePobXml(sourceType, sourceValue));
  const id = crypto.randomUUID();

  return {
    id,
    name,
    className,
    ascendancy,
    league: detectLeague(pob),
    sourceType,
    sourceValue,
    importedAt: new Date().toISOString(),
    notes,
    warnings: [],
    summary: createSummary(pob),
    stages: [createSnapshotStage(id, name, pob)],
    labs: createCharacterCards(id, ascendancy, pob),
    pob,
  };
}

const textOr = <T>(value: unknown, fallback: T) => (typeof value === "string" ? value : fallback);

/** Earlier versions could store an object as league or class; React cannot render one. */
function repairStoredTexts(build: Build): Build {
  const isText = (value: unknown) => value === undefined || typeof value === "string";
  const isIntact =
    typeof build.className === "string" &&
    typeof build.ascendancy === "string" &&
    isText(build.league) &&
    (build.pob?.treeSpecs ?? []).every((spec) => isText(spec.className) && isText(spec.ascendancy));

  if (isIntact) return build;

  return {
    ...build,
    className: textOr(build.className, ""),
    ascendancy: textOr(build.ascendancy, ""),
    league: textOr(build.league, undefined),
    ...(build.pob && {
      pob: {
        ...build.pob,
        treeSpecs: build.pob.treeSpecs.map((spec) => ({
          ...spec,
          className: textOr(spec.className, undefined),
          ascendancy: textOr(spec.ascendancy, undefined),
        })),
      },
    }),
  };
}

export function rehydrateImportedBuild(stored: Build): Build {
  const build = repairStoredTexts(stored);

  // Challenges are not imported data — they are regenerated from their seed, so the
  // PoB snapshot path below would overwrite the challenge with a snapshot of its own
  // requirements sheet (src/services/challenge/README.md, M3).
  if (build.sourceType === "random") {
    return rehydrateChallengeBuild(build);
  }

  if (!build.pob) {
    return build;
  }

  return {
    ...build,
    league: build.league || detectLeague(build.pob),
    notes: sanitizePobNotes(build.pob.notes || build.notes),
    summary: createSummary(build.pob),
    stages: [createSnapshotStage(build.id, build.name, build.pob)],
    labs: createCharacterCards(build.id, build.ascendancy, build.pob),
  };
}

export function createInitialProgress(build: Build): UserProgress {
  const firstStage = build.stages[0];
  const importedLevel = build.pob?.level ?? firstStage?.levelMin ?? 1;

  return {
    id: crypto.randomUUID(),
    buildId: build.id,
    playerLevel: Math.max(1, Math.min(100, importedLevel)),
    currentStageId: firstStage?.id ?? "",
    completedChecklistIds: [],
    pinnedItemIds: [],
    updatedAt: new Date().toISOString(),
  };
}
