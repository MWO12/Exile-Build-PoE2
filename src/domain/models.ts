import type { ZoneVariant } from "@/domain/zones";

export const BUILD_TABS = ["overview", "tree", "gems", "gear", "labs", "notes"] as const;

export type BuildTab = (typeof BUILD_TABS)[number];
/** `random` builds are not imported — they are regenerated from a seed (see domain/challenge.ts). */
export type BuildSourceType = "link" | "code" | "file" | "random";
/** `trial` is PoE2 (Ascendancy Trials), `lab` is only written by the PoE1 challenge generator. */
export type ChecklistType = "quest" | "gear" | "gem" | "lab" | "trial" | "note";
export type GemCategory = "main" | "utility" | "movement" | "aura";
export type PoeAssetStatus =
  | "idle"
  | "ready"
  | "missing-install"
  | "missing-extractor"
  | "syncing"
  | "error";

export interface BuildSummary {
  tagline: string;
  playstyle: string;
  nextUpgrade: string;
  warningCards: string[];
}

export interface PassiveMilestone {
  id: string;
  targetName: string;
  pointsRequired: number;
  instructions: string;
}

export interface GemSetup {
  id: string;
  stageId: string;
  category: GemCategory;
  mainGem: string;
  supportGems: string[];
  optionalGems: string[];
  notes: string;
}

export interface GearPriority {
  id: string;
  slot: string;
  requiredStats: string[];
  preferredStats: string[];
  uniqueSuggestion?: string;
  notes: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  type: ChecklistType;
  required: boolean;
}

export interface LabStep {
  id: string;
  order: number;
  title: string;
  levelHint: string;
  ascendancyChoice: string;
  notes: string;
}

export interface PobTreeSocket {
  nodeId: number;
  itemId: string;
  jewelName?: string;
  jewelBaseType?: string;
  jewelRarity?: string;
  jewelMods?: string[];
}

export interface PobAttributeNodes {
  str: number[];
  dex: number[];
  int: number[];
}

export interface PobTreeSpec {
  /** 1-based position in the export; PoB2 specs carry no id and `activeSpec` is this position. */
  id: string;
  title: string;
  levelHint?: number;
  treeVersion?: string;
  url?: string;
  sockets?: PobTreeSocket[];
  className?: string;
  /** Empty string when the spec has no ascendancy. */
  ascendancy?: string;
  /** Every allocated passive, weapon-set passives included. */
  nodes?: number[];
  /** Passives that only count while a weapon set is active: set number → node ids. */
  weaponSetNodes?: Record<string, number[]>;
  /** What the "+5 to any attribute" passives were set to. */
  attributeNodes?: PobAttributeNodes;
  /** Choices on multiple-choice passives: nodeId → effectId. */
  variantNodes?: Record<string, number>;
  /** Order in which to take the passives: nodeId → step. Each weapon set counts on its own. */
  allocationSteps?: Record<string, number>;
  /** PoE1 only. Mastery selections: nodeId → effectId (plain object for JSON persistence) */
  masteryEffects?: Record<string, number>;
  isActive: boolean;
}

export type GemColor = "red" | "green" | "blue" | "white";
export type GemQualityType = "Default" | "Anomalous" | "Divergent" | "Phantasmal";

export interface PobGem {
  id: string;
  name: string;
  rawName: string;
  level?: number;
  quality?: number;
  enabled: boolean;
  iconUrl?: string;
  isSupport?: boolean;
  /** PoE2 meta gem (holds other skills); the in-game Build Planner rejects these. */
  isMeta?: boolean;
  /** Game id of the gem item (`Metadata/Items/Gems/...`); absent for skills without a gem. */
  gemId?: string;
  corrupted?: boolean;
  /** Author's note on this gem in PoB2. */
  note?: string;
  /** PoE1 only. */
  isVaal?: boolean;
  /** PoE1 only. */
  isAwakened?: boolean;
  /** PoE1 only. */
  qualityType?: GemQualityType;
  /** Attribute colour; PoE2 gems derive it from their attribute requirement. */
  gemColor?: GemColor;
}

export interface PobSkillGroup {
  id: string;
  setId: string;
  setTitle: string;
  label: string;
  slot?: string;
  /** Item that grants this skill, as PoB2 names it. */
  grantedBy?: string;
  /** Weapon sets this group is limited to; absent when it works in all of them. */
  weaponSets?: number[];
  enabled: boolean;
  isSelected: boolean;
  gems: PobGem[];
}

export interface PobItemSlot {
  name: string;
  itemId?: string;
  /** Author's note on this slot in PoB2. */
  note?: string;
}

export interface PobItemSet {
  id: string;
  title: string;
  isActive: boolean;
  slots: PobItemSlot[];
}

/** PoE1 only. */
export type ItemInfluence = "shaper" | "elder" | "crusader" | "hunter" | "redeemer" | "warlord";

export interface PobItem {
  id: string;
  setId: string;
  setTitle: string;
  slot?: string;
  title: string;
  baseType?: string;
  rarity?: string;
  rawText: string;
  iconUrl?: string;
  itemLevel?: number;
  quality?: number;
  corrupted?: boolean;
  /** PoE1 only. */
  influences?: ItemInfluence[];
  /** Number of rune sockets (PoE2). */
  runeSockets?: number;
  /** Names of the socketed runes, soul cores and the like (PoE2). */
  runes?: string[];
  /**
   * Stats worth rolling on this slot. Only challenge items carry them: their
   * bases come without mods, so the card says what to look for instead.
   */
  recommendedStats?: string[];
}

export interface PobData {
  /** Set when the data comes from `.build` files, which know no gem levels and no main skill. */
  origin?: "planner";
  version?: string;
  level: number;
  /** PoE1 only, like both pantheon fields. */
  bandit?: string;
  pantheonMajor?: string;
  pantheonMinor?: string;
  activeTreeSpecId?: string;
  activeItemSetId?: string;
  activeSkillSetId?: string;
  mainSkill?: string;
  treeSpecs: PobTreeSpec[];
  skillGroups: PobSkillGroup[];
  itemSets: PobItemSet[];
  items: PobItem[];
  notes: string;
}

export interface BuildStage {
  id: string;
  buildId: string;
  order: number;
  label: string;
  levelMin: number;
  levelMax: number;
  title: string;
  summary: string;
  passives: PassiveMilestone[];
  gems: GemSetup[];
  gear: GearPriority[];
  checklist: ChecklistItem[];
  notes: string[];
}

export interface Build {
  id: string;
  name: string;
  className: string;
  ascendancy: string;
  league?: string;
  sourceType: BuildSourceType;
  sourceValue: string;
  importedAt: string;
  notes: string;
  warnings: string[];
  summary: BuildSummary;
  stages: BuildStage[];
  labs: LabStep[];
  pob?: PobData;
}

export interface UserProgress {
  id: string;
  buildId: string;
  playerLevel: number;
  /** Character in the game whose level-ups set `playerLevel`, with the last level taken over. */
  character?: { name: string; level: number };
  currentStageId: string;
  completedChecklistIds: string[];
  pinnedItemIds: string[];
  /**
   * P8: passive steps taken per track of the build's plan (`services/passive-plan.ts`).
   * Set by the player or by allocations in the game's log; a value set by hand stays
   * until the next such event.
   */
  passiveSteps?: Partial<Record<"main" | "set1" | "set2" | "set3" | "asc", number>>;
  /** P8: the last move of `passiveSteps` that came from the game's log, for a note in the view. */
  passiveLog?: { name: string; allocated: boolean; track: "main" | "set1" | "set2" | "set3" | "asc"; steps: number };
  /** P8: passive points from quests, typed by the player; absent, the count from the log is used. */
  passiveQuestPoints?: number;
  /** P9: stats the player wants on each slot, for the item check. Kept when the build is fetched again. */
  statPriorities?: StatPriorityTable;
  /** P10: search texts the player saved for this build. Kept when the build is fetched again. */
  customSearches?: CustomSearch[];
  updatedAt: string;
}

/** P10: a search text the player wrote and saved, to paste into the game's search as it is. */
export interface CustomSearch {
  id: string;
  label: string;
  text: string;
}

/** P10: search texts for stash and vendors. */
export interface SearchTextSettings {
  /** Longest search the game takes: 250 characters since patch 0.5.0. */
  maxLength: number;
  /** Saved texts that hold for every build. */
  custom: CustomSearch[];
  /** Id of the entry copied last; the hotkey copies the next one. */
  lastId?: string;
}

/** P11: the zone card in the overlay. */
export interface ZoneCardSettings {
  /** Show the card by itself when a campaign zone is entered; the hotkey works either way. */
  enabled: boolean;
  /** How long the card stays after a zone change, 3 to 60. */
  seconds: number;
}

/** P9: how much a stat matters on a slot. `ignore` also silences a suggestion from the PoB2 item. */
export type StatPriorityLevel = "required" | "wanted" | "ignore";

export interface StatPriority {
  /** A stat line as the game writes it; numbers may be `#` (`+# to maximum Life`). */
  stat: string;
  level: StatPriorityLevel;
  /** Smallest value that counts, summed over all lines of the item with this stat. */
  min?: number;
}

/** P9: scope (`all`, or the id of a loadout's tree spec) → slot as PoB2 names it → priorities. */
export type StatPriorityTable = Record<string, Record<string, StatPriority[]>>;

/** P9: where the item check popup opens. `cursor` picks the side of the pointer away from the game's tooltip. */
export type ItemCheckPosition =
  | "cursor"
  | "cursor-left"
  | "cursor-right"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export interface ItemCheckSettings {
  /** Watch the clipboard for item texts the player copies in the game with Ctrl+C. */
  watch: boolean;
  /** Required stats blink briefly; never with reduced motion. */
  blink: boolean;
  position: ItemCheckPosition;
  /** Seconds until the popup closes by itself, 3 to 60. */
  seconds: number;
  /** Close the popup once the mouse moves away from where it was. */
  closeOnMouseMove: boolean;
}

/** P8: how the next passive point is shown. */
export interface NextPassiveSettings {
  /** How many upcoming passives the "Next" file and the map name, 1 to 5. */
  count: number;
  /** Write `<Build> - Next.build` into the game's Build Planner folder whenever the next step changes. */
  writeNextFile: boolean;
  /** Pulse the next passive on the map; off, or with reduced motion, a still ring marks it. */
  pulse: boolean;
}

export interface AppState {
  builds: Build[];
  selectedBuildId: string | null;
  progressByBuildId: Record<string, UserProgress>;
  activeTab: BuildTab;
  /** Overlay background opacity 0–100 (default 85). */
  overlayOpacity: number;
  nextPassive: NextPassiveSettings;
  /** P8: `seq` of the last passive event from the game's log that was applied, so none counts twice. */
  passiveLogSeq?: number;
  /** P9: item check via Ctrl+C. */
  itemCheck: ItemCheckSettings;
  /** P10: search texts for stash and vendors. */
  searchTexts: SearchTextSettings;
  /** P11: zone cards. */
  zoneCards: ZoneCardSettings;
  /** P11: zone maps the player drew, by area id. */
  zoneNotes: Record<string, ZoneVariant[]>;
}

export interface PoeAssetsState {
  installPath?: string;
  extractorPath?: string;
  cacheDir?: string;
  extractorName?: string;
  manifestPath?: string;
  status: PoeAssetStatus;
  lastSyncAt?: string;
  lastError?: string;
}
