import {
  createContext,
  PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  AppState,
  Build,
  BuildSourceType,
  BuildTab,
  ItemCheckPosition,
  CustomSearch,
  ItemCheckSettings,
  SearchTextSettings,
  NextPassiveSettings,
  ZoneCardSettings,
  StatPriority,
  UserProgress,
} from "@/domain/models";
import { setSlotPriorities } from "@/services/item-check";
import {
  DEFAULT_SEARCH_SETTINGS,
  MAX_CUSTOM_LABEL,
  MAX_CUSTOM_LENGTH,
  MAX_CUSTOM_PER_SCOPE,
  normalizeSearchCustom,
  normalizeSearchSettings,
} from "@/services/search-texts";
import { type PlanTrackId, trackLength } from "@/services/passive-plan";
import { nodeIdForSid, type PassiveLogEvent, passiveEventMove, planOf } from "@/services/passive-progress";
import type { ChallengeDifficulty } from "@/domain/challenge";

import { getBuildTabs, resolveBuildTab } from "@/services/build-tabs";
import { createChallengeBuild } from "@/services/challenge/challenge-build";
import { createImportedBuild, createInitialProgress, rehydrateImportedBuild } from "@/services/importer";
import { getSuggestedPobTreeSpecForLevel } from "@/services/pob-selectors";
import { normalizeZoneNotes } from "@/services/zone-map";
import type { ZoneVariant } from "@/domain/zones";
import { findStageForLevel, getCurrentStage, getNextObjectives, getSelectedBuild } from "@/store/selectors";

export const STORAGE_KEY = "exile-build-poe.state.v1";
/** Copies of stored text that could not be read completely. The first one is never overwritten. */
export const BACKUP_KEYS = [`${STORAGE_KEY}.backup`, `${STORAGE_KEY}.backup.2`, `${STORAGE_KEY}.backup.3`];

type Direction = 1 | -1;

interface AppActions {
  importBuild: (sourceType: BuildSourceType, sourceValue: string) => Promise<void>;
  /** Roll a challenge. Omit the seed to mint a new one, pass it to reproduce a shared challenge. */
  rollChallenge: (difficulty: ChallengeDifficulty, seed?: string) => void;
  selectBuild: (buildId: string) => void;
  deleteBuild: (buildId: string) => void;
  reimportBuild: (buildId: string) => Promise<void>;
  setPobTreeSpec: (buildId: string, specId: string) => void;
  setActiveTab: (tab: BuildTab) => void;
  cycleTab: (direction: Direction) => void;

  setPlayerLevel: (buildId: string, level: number) => void;
  /** Let a character from the game's log set the level of this build; null to stop. */
  linkCharacter: (buildId: string, character: { name: string; level: number } | null) => void;
  /** Take over the levels from the game's log. */
  syncCharacters: (characters: Array<{ name: string; level: number }>) => void;
  toggleChecklist: (buildId: string, itemId: string) => void;
  markNextObjective: (buildId: string) => void;
  togglePin: (buildId: string, itemId: string) => void;
  togglePinNextObjective: (buildId: string) => void;
  setOverlayOpacity: (opacity: number) => void;
  /** P8: move the passive step counter of a track by `delta` steps (clamped to the plan). */
  stepPassive: (buildId: string, track: PlanTrackId, delta: number) => void;
  /** P8: set the passive step counter of a track (clamped to the plan). */
  setPassiveSteps: (buildId: string, track: PlanTrackId, steps: number) => void;
  setNextPassiveSettings: (settings: Partial<NextPassiveSettings>) => void;
  setZoneCardSettings: (settings: Partial<ZoneCardSettings>) => void;
  /** P11: adds the player's own map of a zone, or replaces the one with the same id. */
  saveZoneNote: (areaId: string, variant: ZoneVariant) => void;
  deleteZoneNote: (areaId: string, id: string) => void;
  /** P8: move the step counters of the builds linked to the character of each new log event. */
  applyPassiveEvents: (events: PassiveLogEvent[]) => void;
  /** P8: passive points from quests for the level suggestion; undefined to take them from the log. */
  setPassiveQuestPoints: (buildId: string, points: number | undefined) => void;
  /** P9: settings of the item check via Ctrl+C. */
  setItemCheckSettings: (settings: Partial<ItemCheckSettings>) => void;
  /** P10: the length limit of the game's search. */
  setSearchLength: (maxLength: number) => void;
  /** P10: saves a text for one build (its id) or for all (`global`); without `id` a new one. Returns the id. */
  saveCustomSearch: (scope: string, entry: { id?: string; label: string; text: string }) => string;
  deleteCustomSearch: (scope: string, id: string) => void;
  /** P10: remembers which search text was copied last, for the hotkey that walks the list. */
  setSearchCursor: (id: string | undefined) => void;
  /** P9: replace the stat priorities of one slot, for one loadout (`scope` = tree spec id) or `all`. */
  setStatPriorities: (buildId: string, scope: string, slot: string, entries: StatPriority[]) => void;
}

interface AppStoreValue {
  state: AppState;
  actions: AppActions;
}

type Action =
  /** `normalized`: the payload is already normalized, so it is taken as it is. */
  | { type: "hydrate"; payload: AppState; normalized?: boolean }
  | { type: "import-build"; build: Build }
  | { type: "select-build"; buildId: string }
  | { type: "delete-build"; buildId: string }
  | { type: "replace-build"; oldBuildId: string; build: Build }
  | { type: "set-pob-tree-spec"; buildId: string; specId: string }
  | { type: "set-active-tab"; tab: BuildTab }
  | { type: "cycle-tab"; direction: Direction }
  | { type: "set-player-level"; buildId: string; level: number }
  | { type: "link-character"; buildId: string; character: { name: string; level: number } | null }
  | { type: "sync-characters"; characters: Array<{ name: string; level: number }> }
  | { type: "toggle-checklist"; buildId: string; itemId: string }
  | { type: "mark-next-objective"; buildId: string }
  | { type: "toggle-pin"; buildId: string; itemId: string }
  | { type: "toggle-pin-next-objective"; buildId: string }
  | { type: "set-overlay-opacity"; opacity: number }
  | { type: "step-passive"; buildId: string; track: PlanTrackId; delta: number }
  | { type: "set-passive-steps"; buildId: string; track: PlanTrackId; steps: number }
  | { type: "set-next-passive-settings"; settings: Partial<NextPassiveSettings> }
  | { type: "set-zone-card-settings"; settings: Partial<ZoneCardSettings> }
  | { type: "save-zone-note"; areaId: string; variant: ZoneVariant }
  | { type: "delete-zone-note"; areaId: string; id: string }
  | { type: "apply-passive-events"; events: PassiveLogEvent[] }
  | { type: "set-passive-quest-points"; buildId: string; points: number | undefined }
  | { type: "set-item-check-settings"; settings: Partial<ItemCheckSettings> }
  | { type: "set-search-length"; maxLength: number }
  | { type: "save-custom-search"; scope: string; entry: CustomSearch }
  | { type: "delete-custom-search"; scope: string; id: string }
  | { type: "set-search-cursor"; id: string | undefined }
  | { type: "set-stat-priorities"; buildId: string; scope: string; slot: string; entries: StatPriority[] };

export const DEFAULT_NEXT_PASSIVE: NextPassiveSettings = { count: 1, writeNextFile: false, pulse: true };

function normalizeNextPassive(candidate?: Partial<NextPassiveSettings>): NextPassiveSettings {
  const merged = { ...DEFAULT_NEXT_PASSIVE, ...candidate };
  return { ...merged, count: Math.max(1, Math.min(5, Math.round(merged.count) || 1)) };
}

export const DEFAULT_ZONE_CARDS: ZoneCardSettings = { enabled: true, seconds: 8 };

export function normalizeZoneCards(candidate?: Partial<ZoneCardSettings>): ZoneCardSettings {
  const merged = { ...DEFAULT_ZONE_CARDS, ...candidate };
  const seconds = Math.round(Number(merged.seconds));
  return {
    enabled: merged.enabled !== false,
    seconds: Number.isFinite(seconds) ? Math.max(3, Math.min(60, seconds)) : DEFAULT_ZONE_CARDS.seconds,
  };
}

export const DEFAULT_ITEM_CHECK: ItemCheckSettings = {
  watch: true,
  blink: true,
  position: "cursor",
  seconds: 8,
  closeOnMouseMove: true,
};

const ITEM_CHECK_POSITIONS: ItemCheckPosition[] = [
  "cursor",
  "cursor-left",
  "cursor-right",
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
];

function normalizeItemCheck(candidate?: Partial<ItemCheckSettings>): ItemCheckSettings {
  const merged = { ...DEFAULT_ITEM_CHECK, ...candidate };
  return {
    watch: merged.watch !== false,
    blink: merged.blink !== false,
    position: ITEM_CHECK_POSITIONS.includes(merged.position) ? merged.position : DEFAULT_ITEM_CHECK.position,
    seconds: Math.max(3, Math.min(60, Math.round(merged.seconds) || DEFAULT_ITEM_CHECK.seconds)),
    closeOnMouseMove: merged.closeOnMouseMove !== false,
  };
}

/** Puts a track's counter at `steps`, kept between 0 and the length of the track. */
function setPassiveSteps(state: AppState, buildId: string, track: PlanTrackId, steps: (current: number) => number) {
  const build = state.builds.find((entry) => entry.id === buildId);
  if (!build?.pob) return state;

  const progress = state.progressByBuildId[buildId];
  const length = trackLength(planOf(build.pob), track);
  const current = progress?.passiveSteps?.[track] ?? 0;
  const next = Math.max(0, Math.min(length, steps(current)));

  if (next === current) return state;

  return updateProgress(state, buildId, (entry) => ({ ...entry, passiveSteps: { ...entry.passiveSteps, [track]: next } }));
}

/** One passive from the log, for every build linked to its character whose plan has the passive. */
function applyPassiveEvent(state: AppState, event: PassiveLogEvent): AppState {
  const nodeId = nodeIdForSid(event.id);
  if (nodeId === undefined || !event.character) return state;

  return state.builds.reduce((next, { id: buildId, pob }) => {
    const progress = next.progressByBuildId[buildId];
    if (!pob || !progress || progress.character?.name !== event.character) return next;

    const move = passiveEventMove(planOf(pob), progress.passiveSteps ?? {}, nodeId, event.allocated);
    if (!move) return next;

    return updateProgress(next, buildId, (current) => ({
      ...current,
      passiveSteps: { ...current.passiveSteps, [move.track]: move.steps },
      passiveLog: { name: event.name, allocated: event.allocated, ...move },
    }));
  }, state);
}

const defaultState: AppState = {
  builds: [],
  selectedBuildId: null,
  progressByBuildId: {},
  activeTab: "overview",
  overlayOpacity: 85,
  nextPassive: DEFAULT_NEXT_PASSIVE,
  itemCheck: DEFAULT_ITEM_CHECK,
  searchTexts: DEFAULT_SEARCH_SETTINGS,
  zoneCards: DEFAULT_ZONE_CARDS,
  zoneNotes: {},
};

const AppStoreContext = createContext<AppStoreValue | null>(null);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Undefined when the stored build is broken, so it does not take the others down with it. */
function normalizeBuild(stored: unknown): Build | undefined {
  try {
    const build = rehydrateImportedBuild(stored as Build);
    const isUsable =
      typeof build.id === "string" &&
      typeof build.name === "string" &&
      Array.isArray(build.labs) &&
      build.stages.length > 0 &&
      build.stages.every((stage) => Array.isArray(stage.checklist));

    return isUsable ? build : undefined;
  } catch (err) {
    console.error("[Store] Could not read a stored build:", err);
    return undefined;
  }
}

function normalizeProgress(build: Build, stored: unknown): UserProgress {
  if (!isRecord(stored)) return createInitialProgress(build);

  const progress = stored as unknown as UserProgress;
  const isComplete =
    Number.isFinite(progress.playerLevel) &&
    Array.isArray(progress.completedChecklistIds) &&
    Array.isArray(progress.pinnedItemIds);
  if (isComplete) return progress;

  const initial = createInitialProgress(build);
  return {
    ...initial,
    ...progress,
    playerLevel: Number.isFinite(progress.playerLevel) ? progress.playerLevel : initial.playerLevel,
    completedChecklistIds: Array.isArray(progress.completedChecklistIds) ? progress.completedChecklistIds : [],
    pinnedItemIds: Array.isArray(progress.pinnedItemIds) ? progress.pinnedItemIds : [],
  };
}

function normalizeState(candidate: Partial<AppState>): AppState {
  const builds = (Array.isArray(candidate.builds) ? candidate.builds : []).flatMap(
    (stored) => normalizeBuild(stored) ?? [],
  );
  const progressByBuildId: Record<string, unknown> = isRecord(candidate.progressByBuildId)
    ? candidate.progressByBuildId
    : {};
  const selectedBuildId =
    (candidate.selectedBuildId && builds.some((build) => build.id === candidate.selectedBuildId)
      ? candidate.selectedBuildId
      : null) ??
    builds[0]?.id ??
    null;

  return {
    builds,
    selectedBuildId,
    progressByBuildId: Object.fromEntries(
      builds.map((build) => [build.id, normalizeProgress(build, progressByBuildId[build.id])]),
    ),
    activeTab: candidate.activeTab ?? "overview",
    overlayOpacity: candidate.overlayOpacity ?? 85,
    nextPassive: normalizeNextPassive(candidate.nextPassive),
    passiveLogSeq: candidate.passiveLogSeq,
    itemCheck: normalizeItemCheck(candidate.itemCheck),
    searchTexts: normalizeSearchSettings(candidate.searchTexts),
    zoneCards: normalizeZoneCards(candidate.zoneCards),
    zoneNotes: normalizeZoneNotes(candidate.zoneNotes),
  };
}

/**
 * Keeps a copy of stored text before the app writes over it: all of it, or only the builds that
 * could not be read when a copy exists already or the storage is too full for another one.
 * False when nothing could be saved.
 */
function backUpStoredText(raw: string, dropped?: Partial<AppState>): boolean {
  try {
    const droppedText = dropped && JSON.stringify(dropped);
    const copies = BACKUP_KEYS.map((key) => window.localStorage.getItem(key));

    // The other window, or an earlier start, was faster.
    if (copies.some((copy) => copy !== null && (copy === raw || copy === droppedText))) return true;

    const free = copies.indexOf(null);
    const key = BACKUP_KEYS[free === -1 ? BACKUP_KEYS.length - 1 : free];
    const candidates = droppedText === undefined ? [raw] : free === 0 ? [raw, droppedText] : [droppedText];

    return candidates.some((text) => {
      try {
        window.localStorage.setItem(key, text);
        return true;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

interface LoadedState {
  state: AppState;
  /** False when the stored text holds something that is neither in `state` nor in a backup. */
  canPersist: boolean;
}

/** Throws when the text is no stored state at all. */
function readStoredText(raw: string): LoadedState {
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed)) throw new Error("The stored state is not an object");

  const candidate = parsed as Partial<AppState>;
  const state = normalizeState(candidate);

  if (candidate.builds !== undefined && !Array.isArray(candidate.builds)) {
    return { state, canPersist: backUpStoredText(raw) };
  }

  const stored: unknown[] = candidate.builds ?? [];
  if (state.builds.length === stored.length) return { state, canPersist: true };

  const loadedIds = new Set(state.builds.map((build) => build.id));
  const isDropped = (build: unknown) => !isRecord(build) || !loadedIds.has(build.id as string);
  const dropped = {
    builds: stored.filter(isDropped),
    progressByBuildId: Object.fromEntries(
      Object.entries(candidate.progressByBuildId ?? {}).filter(([id]) => !loadedIds.has(id)),
    ),
  } as Partial<AppState>;

  return { state, canPersist: backUpStoredText(raw, dropped) };
}

export function loadStoredState(): LoadedState {
  let raw: string | null = null;

  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? readStoredText(raw) : { state: defaultState, canPersist: true };
  } catch (err) {
    console.error("[Store] Could not load the stored state:", err);
    return { state: defaultState, canPersist: raw !== null && backUpStoredText(raw) };
  }
}

function refreshProgress(buildId: string, buildState: AppState, nextProgress: UserProgress) {
  const build = buildState.builds.find((entry) => entry.id === buildId);
  if (!build) {
    return nextProgress;
  }

  const currentStage = findStageForLevel(build, nextProgress.playerLevel);

  return {
    ...nextProgress,
    currentStageId: currentStage.id,
    updatedAt: new Date().toISOString(),
  };
}

function updateBuild(state: AppState, buildId: string, updater: (build: Build) => Build) {
  let didUpdate = false;

  const builds = state.builds.map((build) => {
    if (build.id !== buildId) {
      return build;
    }

    didUpdate = true;
    return updater(build);
  });

  return didUpdate ? { ...state, builds } : state;
}

/** Everything the importer derives from a build describes the selected loadout, so it has to follow. */
function selectPobTreeSpec(build: Build, specId: string): Build {
  if (!build.pob) {
    return build;
  }

  const selected = { ...build, pob: { ...build.pob, activeTreeSpecId: specId } };

  // A challenge is generated from its seed and does not depend on the selected tree.
  return build.sourceType === "random" ? selected : rehydrateImportedBuild(selected);
}

function updateProgress(
  state: AppState,
  buildId: string,
  updater: (progress: UserProgress) => UserProgress,
): AppState {
  const current = state.progressByBuildId[buildId];
  if (!current) {
    return state;
  }

  const nextProgress = refreshProgress(buildId, state, updater(current));

  return {
    ...state,
    progressByBuildId: {
      ...state.progressByBuildId,
      [buildId]: nextProgress,
    },
  };
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case "hydrate":
      return action.normalized ? action.payload : normalizeState(action.payload);
    case "import-build": {
      const { build } = action;
      const progress = createInitialProgress(build);

      return {
        ...state,
        builds: [build, ...state.builds],
        selectedBuildId: build.id,
        activeTab: "overview",
        progressByBuildId: {
          ...state.progressByBuildId,
          [build.id]: progress,
        },
      };
    }
    case "select-build":
      return {
        ...state,
        selectedBuildId: action.buildId,
      };
    case "delete-build": {
      const remaining = state.builds.filter((b) => b.id !== action.buildId);
      const { [action.buildId]: _removed, ...restProgress } = state.progressByBuildId;
      const nextSelectedId =
        state.selectedBuildId === action.buildId
          ? remaining[0]?.id ?? null
          : state.selectedBuildId;

      return {
        ...state,
        builds: remaining,
        selectedBuildId: nextSelectedId,
        progressByBuildId: restProgress,
      };
    }
    case "replace-build": {
      const { oldBuildId, build } = action;
      const previous = state.progressByBuildId[oldBuildId];
      // The passives the player has taken in the game stay taken when the build is fetched again.
      const progress = {
        ...createInitialProgress(build),
        ...(previous?.passiveSteps && { passiveSteps: previous.passiveSteps }),
        ...(previous?.passiveQuestPoints !== undefined && { passiveQuestPoints: previous.passiveQuestPoints }),
        ...(previous?.statPriorities && { statPriorities: previous.statPriorities }),
        ...(previous?.customSearches && { customSearches: previous.customSearches }),
      };
      const character = previous?.character;

      const replaced: AppState = {
        ...state,
        builds: state.builds.map((b) => (b.id === oldBuildId ? build : b)),
        selectedBuildId: state.selectedBuildId === oldBuildId ? build.id : state.selectedBuildId,
        progressByBuildId: {
          ...state.progressByBuildId,
          [oldBuildId]: undefined as never,
          [build.id]: progress,
        },
      };

      return character ? reducer(replaced, { type: "link-character", buildId: build.id, character }) : replaced;
    }
    case "set-pob-tree-spec":
      return updateBuild(state, action.buildId, (build) => {
        if (!build.pob || !build.pob.treeSpecs.some((spec) => spec.id === action.specId)) {
          return build;
        }

        return selectPobTreeSpec(build, action.specId);
      });
    case "set-active-tab":
      return {
        ...state,
        activeTab: action.tab,
      };
    case "cycle-tab": {
      const build = getSelectedBuild(state);
      const tabs = getBuildTabs(build);
      const currentIndex = tabs.indexOf(resolveBuildTab(build, state.activeTab));
      const nextIndex = (currentIndex + action.direction + tabs.length) % tabs.length;

      return {
        ...state,
        activeTab: tabs[nextIndex],
      };
    }
    case "set-player-level":
      {
        const nextLevel = Math.max(1, Math.min(100, action.level));
        const nextState = updateProgress(state, action.buildId, (progress) => ({
          ...progress,
          playerLevel: nextLevel,
        }));

        return updateBuild(nextState, action.buildId, (build) => {
          const suggestedTreeSpec = getSuggestedPobTreeSpecForLevel(build.pob, nextLevel);

          if (!build.pob || !suggestedTreeSpec || build.pob.activeTreeSpecId === suggestedTreeSpec.id) {
            return build;
          }

          return selectPobTreeSpec(build, suggestedTreeSpec.id);
        });
      }
    case "link-character": {
      const { buildId, character } = action;
      const linked = updateProgress(state, buildId, (progress) => ({
        ...progress,
        character: character ? { name: character.name, level: character.level } : undefined,
      }));

      return character ? reducer(linked, { type: "set-player-level", buildId, level: character.level }) : linked;
    }
    case "sync-characters":
      return state.builds.reduce((next, { id: buildId, pob }) => {
        const progress = next.progressByBuildId[buildId];
        const character = action.characters.find((entry) => entry.name === progress?.character?.name);

        // Only a new level counts, so a level set by hand stays until the next level-up.
        if (!progress || !character || character.level === progress.character?.level) return next;

        const levelled = reducer(next, { type: "link-character", buildId, character });
        const isSameSuggestion =
          getSuggestedPobTreeSpecForLevel(pob, progress.playerLevel)?.id ===
          getSuggestedPobTreeSpecForLevel(pob, character.level)?.id;

        // Nobody touched the app: leave the loadout the player chose until another one is due.
        return isSameSuggestion ? { ...levelled, builds: next.builds } : levelled;
      }, state);
    case "toggle-checklist":
      return updateProgress(state, action.buildId, (progress) => {
        const completed = new Set(progress.completedChecklistIds);

        if (completed.has(action.itemId)) {
          completed.delete(action.itemId);
        } else {
          completed.add(action.itemId);
        }

        return {
          ...progress,
          completedChecklistIds: [...completed],
        };
      });
    case "mark-next-objective": {
      const build = state.builds.find((entry) => entry.id === action.buildId);
      const progress = state.progressByBuildId[action.buildId];

      if (!build || !progress) {
        return state;
      }

      const nextObjective = getNextObjectives(build, progress, 1)[0];
      if (!nextObjective) {
        return state;
      }

      return reducer(state, {
        type: "toggle-checklist",
        buildId: action.buildId,
        itemId: nextObjective.id,
      });
    }
    case "toggle-pin":
      return updateProgress(state, action.buildId, (progress) => {
        const pinned = new Set(progress.pinnedItemIds);

        if (pinned.has(action.itemId)) {
          pinned.delete(action.itemId);
        } else {
          pinned.add(action.itemId);
        }

        return {
          ...progress,
          pinnedItemIds: [...pinned],
        };
      });
    case "toggle-pin-next-objective": {
      const build = state.builds.find((entry) => entry.id === action.buildId);
      const progress = state.progressByBuildId[action.buildId];

      if (!build || !progress) {
        return state;
      }

      const currentStage = getCurrentStage(build, progress);
      const nextObjective =
        getNextObjectives(build, progress, 1)[0] ??
        currentStage.checklist[0];

      if (!nextObjective) {
        return state;
      }

      return reducer(state, {
        type: "toggle-pin",
        buildId: action.buildId,
        itemId: nextObjective.id,
      });
    }
    case "set-overlay-opacity":
      return {
        ...state,
        overlayOpacity: Math.max(20, Math.min(100, action.opacity)),
      };
    case "step-passive":
      return setPassiveSteps(state, action.buildId, action.track, (current) => current + action.delta);
    case "set-passive-steps":
      return setPassiveSteps(state, action.buildId, action.track, () => action.steps);
    case "set-zone-card-settings":
      return { ...state, zoneCards: normalizeZoneCards({ ...state.zoneCards, ...action.settings }) };
    case "save-zone-note": {
      const notes = state.zoneNotes[action.areaId] ?? [];
      const isKnown = notes.some((note) => note.id === action.variant.id);
      const next = isKnown ? notes.map((note) => (note.id === action.variant.id ? action.variant : note)) : [...notes, action.variant];
      return { ...state, zoneNotes: normalizeZoneNotes({ ...state.zoneNotes, [action.areaId]: next }) };
    }
    case "delete-zone-note": {
      const next = (state.zoneNotes[action.areaId] ?? []).filter((note) => note.id !== action.id);
      return { ...state, zoneNotes: normalizeZoneNotes({ ...state.zoneNotes, [action.areaId]: next }) };
    }
    case "set-next-passive-settings":
      return { ...state, nextPassive: normalizeNextPassive({ ...state.nextPassive, ...action.settings }) };
    case "apply-passive-events": {
      // Both windows get the same events, and the main window gets them again after a reload.
      const fresh = action.events
        .filter((event) => event.seq > (state.passiveLogSeq ?? 0))
        .sort((left, right) => left.seq - right.seq);

      if (fresh.length === 0) return state;

      return { ...fresh.reduce(applyPassiveEvent, state), passiveLogSeq: fresh[fresh.length - 1].seq };
    }
    case "set-passive-quest-points":
      return updateProgress(state, action.buildId, (progress) => ({
        ...progress,
        passiveQuestPoints:
          action.points === undefined ? undefined : Math.max(0, Math.min(99, Math.round(action.points) || 0)),
      }));
    case "set-item-check-settings":
      return { ...state, itemCheck: normalizeItemCheck({ ...state.itemCheck, ...action.settings }) };
    case "set-stat-priorities":
      return updateProgress(state, action.buildId, (progress) => ({
        ...progress,
        statPriorities: setSlotPriorities(progress.statPriorities, action.scope, action.slot, action.entries),
      }));
    case "set-search-length":
      return { ...state, searchTexts: normalizeSearchSettings({ ...state.searchTexts, maxLength: action.maxLength }) };
    case "save-custom-search": {
      const upsert = (list: CustomSearch[] | undefined) => {
        const entry: CustomSearch = {
          id: action.entry.id,
          label: action.entry.label.trim().slice(0, MAX_CUSTOM_LABEL),
          text: action.entry.text.trim().slice(0, MAX_CUSTOM_LENGTH),
        };
        if (!entry.text) return list ?? [];
        const others = (list ?? []).filter((item) => item.id !== entry.id);
        const index = (list ?? []).findIndex((item) => item.id === entry.id);
        const next = index >= 0 ? (list ?? []).map((item) => (item.id === entry.id ? entry : item)) : [...others, entry];
        return normalizeSearchCustom(next.slice(0, MAX_CUSTOM_PER_SCOPE));
      };

      if (action.scope === "global") {
        return { ...state, searchTexts: { ...state.searchTexts, custom: upsert(state.searchTexts.custom) } };
      }
      return updateProgress(state, action.scope, (progress) => ({ ...progress, customSearches: upsert(progress.customSearches) }));
    }
    case "delete-custom-search": {
      const without = (list: CustomSearch[] | undefined) => (list ?? []).filter((item) => item.id !== action.id);

      if (action.scope === "global") {
        return { ...state, searchTexts: { ...state.searchTexts, custom: without(state.searchTexts.custom) } };
      }
      return updateProgress(state, action.scope, (progress) => {
        const { customSearches: _dropped, ...rest } = progress;
        const kept = without(progress.customSearches);
        return kept.length > 0 ? { ...rest, customSearches: kept } : rest;
      });
    }
    case "set-search-cursor": {
      const { lastId: _previous, ...rest } = state.searchTexts;
      return { ...state, searchTexts: { ...rest, ...(action.id && { lastId: action.id }) } as SearchTextSettings };
    }
    default:
      return state;
  }
}

export function AppStoreProvider({ children }: PropsWithChildren) {
  const [loaded] = useState(loadStoredState);
  const [state, dispatch] = useReducer(reducer, loaded.state);
  // Writing while this is false would destroy stored builds of which there is no copy.
  const canPersistRef = useRef(loaded.canPersist);
  // Last value this window is known to agree with, so a state change that merely
  // echoes a sibling window's write is not written back. Without it the main
  // window and the overlay bounce `storage` events off each other on every change.
  const lastSyncedRef = useRef<string | null>(null);
  // Lets `actions` stay referentially stable across renders while still reading
  // the current state; consumers that only depend on actions stop re-rendering.
  const stateRef = useRef(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const serialized = JSON.stringify(state);

    if (serialized === lastSyncedRef.current) {
      return;
    }

    if (!canPersistRef.current) {
      console.error("[Store] Not saving: the stored state could neither be read nor backed up.");
      return;
    }

    lastSyncedRef.current = serialized;

    try {
      window.localStorage.setItem(STORAGE_KEY, serialized);
    } catch (err) {
      // Quota is the realistic failure here: a few imported builds carry the full
      // passive tree. Losing persistence must not take the running session down.
      console.error("[Store] Could not persist state:", err);
    }
  }, [state]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !event.newValue) {
        return;
      }

      try {
        const { state: payload, canPersist } = readStoredText(event.newValue);
        canPersistRef.current = canPersist;
        lastSyncedRef.current = JSON.stringify(payload);
        // Taken as it is: normalizing again could serialize differently and make this window
        // write an older state back, which lost steps when the step hotkey was pressed quickly.
        dispatch({ type: "hydrate", payload, normalized: true });
      } catch (err) {
        console.error("[Store] Ignored malformed state from another window:", err);
      }
    };

    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const actions = useMemo<AppActions>(() => ({
    importBuild: async (sourceType, sourceValue) => {
      const build = await createImportedBuild(sourceType, sourceValue);
      dispatch({ type: "import-build", build });
    },
    // Synchronous on purpose: a challenge is generated locally from a seed, with
    // no source to fetch and nothing that can fail at the I/O level.
    rollChallenge: (difficulty, seed) =>
      dispatch({ type: "import-build", build: createChallengeBuild(difficulty, seed) }),
    selectBuild: (buildId) => dispatch({ type: "select-build", buildId }),
    deleteBuild: (buildId) => dispatch({ type: "delete-build", buildId }),
    // Rejects on failure, exactly like importBuild, so the caller can surface the
    // reason. Swallowing it here left the reimport button looking like a no-op.
    reimportBuild: async (buildId) => {
      const build = stateRef.current.builds.find((entry) => entry.id === buildId);

      if (!build) {
        throw new Error(`Unknown build: ${buildId}`);
      }

      const fresh = await createImportedBuild(build.sourceType, build.sourceValue);
      dispatch({ type: "replace-build", oldBuildId: buildId, build: fresh });
    },
    setPobTreeSpec: (buildId, specId) =>
      dispatch({ type: "set-pob-tree-spec", buildId, specId }),
    setActiveTab: (tab) => dispatch({ type: "set-active-tab", tab }),
    cycleTab: (direction) => dispatch({ type: "cycle-tab", direction }),
    setPlayerLevel: (buildId, level) => dispatch({ type: "set-player-level", buildId, level }),
    linkCharacter: (buildId, character) => dispatch({ type: "link-character", buildId, character }),
    syncCharacters: (characters) => dispatch({ type: "sync-characters", characters }),
    toggleChecklist: (buildId, itemId) =>
      dispatch({ type: "toggle-checklist", buildId, itemId }),
    markNextObjective: (buildId) => dispatch({ type: "mark-next-objective", buildId }),
    togglePin: (buildId, itemId) => dispatch({ type: "toggle-pin", buildId, itemId }),
    togglePinNextObjective: (buildId) =>
      dispatch({ type: "toggle-pin-next-objective", buildId }),
    setOverlayOpacity: (opacity) =>
      dispatch({ type: "set-overlay-opacity", opacity }),
    stepPassive: (buildId, track, delta) => dispatch({ type: "step-passive", buildId, track, delta }),
    setPassiveSteps: (buildId, track, steps) => dispatch({ type: "set-passive-steps", buildId, track, steps }),
    setZoneCardSettings: (settings) => dispatch({ type: "set-zone-card-settings", settings }),
    saveZoneNote: (areaId, variant) => dispatch({ type: "save-zone-note", areaId, variant }),
    deleteZoneNote: (areaId, id) => dispatch({ type: "delete-zone-note", areaId, id }),
    setNextPassiveSettings: (settings) => dispatch({ type: "set-next-passive-settings", settings }),
    applyPassiveEvents: (events) => dispatch({ type: "apply-passive-events", events }),
    setPassiveQuestPoints: (buildId, points) => dispatch({ type: "set-passive-quest-points", buildId, points }),
    setItemCheckSettings: (settings) => dispatch({ type: "set-item-check-settings", settings }),
    setSearchLength: (maxLength) => dispatch({ type: "set-search-length", maxLength }),
    saveCustomSearch: (scope, entry) => {
      const id = entry.id ?? `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      dispatch({ type: "save-custom-search", scope, entry: { id, label: entry.label, text: entry.text } });
      return id;
    },
    deleteCustomSearch: (scope, id) => dispatch({ type: "delete-custom-search", scope, id }),
    setSearchCursor: (id) => dispatch({ type: "set-search-cursor", id }),
    setStatPriorities: (buildId, scope, slot, entries) =>
      dispatch({ type: "set-stat-priorities", buildId, scope, slot, entries }),
  }), []);

  const value = useMemo<AppStoreValue>(() => ({ state, actions }), [state, actions]);

  return (
    <AppStoreContext.Provider value={value}>
      {children}
    </AppStoreContext.Provider>
  );
}

export function useAppStore() {
  const context = useContext(AppStoreContext);

  if (!context) {
    throw new Error("useAppStore must be used within AppStoreProvider");
  }

  return context;
}
