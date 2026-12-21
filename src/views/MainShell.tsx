import { publishHotkeys } from "@/services/hotkey-state";
import { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { BuildTabContent } from "@/components/BuildTabContent";
import { LevelStepper, LoadoutTrack } from "@/components/poe2/BuildControls";
import { ExportMenu } from "@/components/poe2/ExportMenu";
import { GameLogMenu } from "@/components/poe2/GameLogMenu";
import { ImportForm } from "@/components/poe2/ImportForm";
import { Poe2TabContent } from "@/components/poe2/Poe2TabContent";
import { CHALLENGE_MODE_ENABLED } from "@/config/features";
import type { BuildSourceType } from "@/domain/models";
import { CHALLENGE_DIFFICULTIES, type ChallengeDifficulty } from "@/domain/challenge";
import { getBuildTabs, isPoe2Build, resolveBuildTab } from "@/services/build-tabs";
import { DIFFICULTY_LABEL_KEYS } from "@/services/challenge/generator";
import { normalizeSeed, parseChallengeCode } from "@/services/challenge/rng";
import { formatBuildClass } from "@/services/pob-display";
import { useAppStore } from "@/store/app-store";
import { getBuildProgress, getCurrentStage, getPinnedItems, getSelectedBuild } from "@/store/selectors";
import { useI18n, SUPPORTED_LOCALES, type Locale } from "@/i18n";
import type { TranslationKey } from "@/i18n/locales/en";

const LOCALE_SHORT: Record<Locale, string> = {
  en: "EN",
  "pt-BR": "PT",
  es: "ES",
  fr: "FR",
  de: "DE",
  ru: "RU",
  ko: "한",
  "zh-CN": "中",
  ja: "日",
  th: "ไท",
};

const DIFFICULTY_HINT_KEYS: Record<ChallengeDifficulty, TranslationKey> = {
  easy: "challenge.difficultyHint.easy",
  medium: "challenge.difficultyHint.medium",
  hard: "challenge.difficultyHint.hard",
  extreme: "challenge.difficultyHint.extreme",
};

const HOTKEY_ACTIONS: Array<{ action: HotkeyAction; labelKey: TranslationKey }> = [
  { action: "toggle-overlay", labelKey: "settings.hotkeyOverlay" },
  { action: "mark-objective", labelKey: "settings.hotkeyMark" },
  { action: "adjust-level", labelKey: "settings.hotkeyLevel" },
  { action: "next-tab", labelKey: "settings.hotkeyNextTab" },
  { action: "prev-tab", labelKey: "settings.hotkeyPrevTab" },
  { action: "toggle-pin", labelKey: "settings.hotkeyPin" },
  { action: "next-passive", labelKey: "settings.hotkeyNextPassive" },
  { action: "passive-step-forward", labelKey: "settings.hotkeyPassiveForward" },
  { action: "passive-step-back", labelKey: "settings.hotkeyPassiveBack" },
  { action: "copy-passive-search", labelKey: "settings.hotkeyPassiveSearch" },
  { action: "item-check-again", labelKey: "settings.hotkeyItemCheckAgain" },
  { action: "copy-search-text", labelKey: "settings.hotkeyCopySearchText" },
  { action: "zone-card", labelKey: "settings.hotkeyZoneCard" },
];

/** Convert Electron accelerator string to a human-readable display. */
function displayAccelerator(acc: string): string {
  return acc
    .replace(/CommandOrControl/g, "Ctrl")
    .replace(/\+/g, " + ");
}

export function MainShell() {
  const { state, actions } = useAppStore();
  const { t, locale, setLocale } = useI18n();
  const [openPanel, setOpenPanel] = useState<"hotkeys" | "lang" | "opacity" | "update" | "help" | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; right: number } | null>(null);
  const [error, setError] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [buildFilter, setBuildFilter] = useState("");
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [updateCheckState, setUpdateCheckState] = useState<"idle" | "checking" | "upToDate">("idle");
  const [currentVersion, setCurrentVersion] = useState<string | null>(null);
  const [hotkeys, setHotkeysLocal] = useState<HotkeyState | null>(null);
  // The gear tab's hint reads the same state, so it follows every change made here.
  const setHotkeys = (next: HotkeyState | null) => {
    setHotkeysLocal(next);
    publishHotkeys(next);
  };
  const [recordingAction, setRecordingAction] = useState<HotkeyAction | null>(null);
  const [challengeDifficulty, setChallengeDifficulty] = useState<ChallengeDifficulty>("medium");
  const [challengeSeed, setChallengeSeed] = useState("");
  const [challengeError, setChallengeError] = useState("");

  // Load hotkeys when hotkeys panel opens
  useEffect(() => {
    if (openPanel === "hotkeys" && !hotkeys && window.desktop?.getHotkeys) {
      window.desktop
        .getHotkeys()
        .then(setHotkeys)
        .catch((err) => console.error("[Hotkeys] Could not read config:", err));
    }
  }, [openPanel, hotkeys]);

  // Keyboard listener for recording mode
  useEffect(() => {
    if (!recordingAction) return;
    function onKeyDown(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") { setRecordingAction(null); return; }
      // Ignore bare modifier presses
      if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;

      const parts: string[] = [];
      if (e.ctrlKey || e.metaKey) parts.push("CommandOrControl");
      if (e.shiftKey) parts.push("Shift");
      if (e.altKey) parts.push("Alt");

      // Map special keys to Electron accelerator names
      const keyMap: Record<string, string> = {
        ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
        " ": "Space", Enter: "Return", Backspace: "Backspace", Delete: "Delete",
        Tab: "Tab", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown",
        Insert: "Insert",
      };
      const key = keyMap[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key);
      parts.push(key);

      const accelerator = parts.join("+");
      if (window.desktop?.setHotkey && recordingAction) {
        window.desktop
          .setHotkey(recordingAction, accelerator)
          .then((next) => {
            // `next.failed` drives the conflict badge below: the accelerator is
            // saved either way, but the OS may have refused to bind it.
            setHotkeys(next);
            setRecordingAction(null);
          })
          .catch((err) => {
            console.error("[Hotkeys] Could not save binding:", err);
            setRecordingAction(null);
          });
      }
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recordingAction]);

  const build = getSelectedBuild(state);
  const progress = build ? getBuildProgress(state, build.id) : undefined;
  const currentStage = build && progress ? getCurrentStage(build, progress) : undefined;
  const pinnedItems = build && progress ? getPinnedItems(build, progress) : [];
  const activeTab = resolveBuildTab(build, state.activeTab);

  useEffect(() => {
    document.body.dataset.view = "main";
  }, []);

  useEffect(() => {
    const d = window.desktop;
    if (!d) return;
    const unsub1 = d.onUpdateAvailable((version) => { setUpdateVersion(version); setUpdateCheckState("idle"); setOpenPanel("update"); });
    const unsub2 = d.onDownloadProgress((percent) => setUpdateProgress(percent));
    const unsub3 = d.onUpdateDownloaded(() => { setUpdateReady(true); setUpdateProgress(null); });
    const unsub4 = d.onUpToDate(() => setUpdateCheckState("upToDate"));
    const unsub5 = d.onUpdateError(() => setUpdateCheckState("upToDate"));
    return () => { unsub1(); unsub2(); unsub3(); unsub4(); unsub5(); };
  }, []);

  // Recalculate dropdown position when panel opens or window resizes
  const updateDropdownPos = useCallback(() => {
    if (!panelRef.current) return;
    const rect = panelRef.current.getBoundingClientRect();
    setDropdownPos({ top: rect.bottom + 8, right: window.innerWidth - rect.right });
  }, []);

  useEffect(() => {
    if (!openPanel) { setDropdownPos(null); return; }
    updateDropdownPos();
    const handleClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (dropdownRef.current?.contains(target)) return;
      setOpenPanel(null);
    };
    window.addEventListener("resize", updateDropdownPos);
    document.addEventListener("mousedown", handleClick);
    return () => {
      window.removeEventListener("resize", updateDropdownPos);
      document.removeEventListener("mousedown", handleClick);
    };
  }, [openPanel, updateDropdownPos]);

  const runImport = async (action: () => Promise<void>) => {
    try {
      setIsImporting(true);
      await action();
      setError("");
      return true;
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : t("import.genericError"));
      return false;
    } finally {
      setIsImporting(false);
    }
  };

  const handleImport = (sourceType: BuildSourceType, value: string) =>
    runImport(() => actions.importBuild(sourceType, value));

  /**
   * With a seed typed in, the challenge is reproduced exactly (the seed is the
   * whole challenge); with the field empty, a fresh seed is minted. A seed that
   * cannot be parsed is refused rather than quietly rolling a different one.
   */
  const handleRollChallenge = () => {
    const typed = challengeSeed.trim();

    if (!typed) {
      actions.rollChallenge(challengeDifficulty);
      setChallengeError("");
      return;
    }

    const parsedCode = parseChallengeCode(typed);

    if (parsedCode) {
      setChallengeDifficulty(parsedCode.difficulty);
      actions.rollChallenge(parsedCode.difficulty, parsedCode.seed);
      setChallengeSeed("");
      setChallengeError("");
      return;
    }

    // A bare seed with no `difficulty:` prefix uses the selected difficulty.
    const bareSeed = normalizeSeed(typed);

    if (!bareSeed) {
      setChallengeError(t("challenge.invalidSeed"));
      return;
    }

    actions.rollChallenge(challengeDifficulty, bareSeed);
    setChallengeSeed("");
    setChallengeError("");
  };

  const toggleOverlay = () => {
    if (window.desktop) {
      void window.desktop.toggleOverlay();
    }
  };

  const resetOverlayPosition = () => {
    if (window.desktop) {
      void window.desktop.resetOverlayPosition();
    }
  };

  return (
    <div className="eb-shell">
      <aside className="eb-sidebar">
        <p className="eb-brand">
          <svg aria-hidden="true" viewBox="0 0 32 32">
            <path d="M9 9v14M10 22c2-7 12-5 13-13" />
            <circle cx="9" cy="8" r="4" />
            <circle cx="23" cy="8" r="4" />
            <circle cx="9" cy="24" r="4" />
          </svg>
          {t("header.appName")}
        </p>

        <section className="eb-side-section is-builds">
          <h2>
            {t("builds.heading")} <span>{state.builds.length}</span>
          </h2>
          {state.builds.length === 0 ? (
            <p className="subtle">{t("builds.empty")}</p>
          ) : (
            <div className="build-list">
              {state.builds.length > 3 && (
                <input
                  className="build-filter"
                  type="text"
                  placeholder={t("builds.searchPlaceholder")}
                  value={buildFilter}
                  onChange={(e) => setBuildFilter(e.target.value)}
                />
              )}
              {(() => {
                const q = buildFilter.toLowerCase().trim();
                const filtered = q
                  ? state.builds.filter((b) =>
                      b.name.toLowerCase().includes(q) ||
                      b.className.toLowerCase().includes(q) ||
                      b.ascendancy.toLowerCase().includes(q) ||
                      (b.league ?? "").toLowerCase().includes(q)
                    )
                  : state.builds;
                const grouped = new Map<string, typeof state.builds>();
                for (const entry of filtered) {
                  const key = entry.league || t("builds.unknownLeague");
                  const group = grouped.get(key);
                  if (group) group.push(entry);
                  else grouped.set(key, [entry]);
                }
                return [...grouped.entries()].map(([league, entries]) => (
                  <div key={league} className="build-league-group">
                    <span className="build-league-label">{league}</span>
                    {entries.map((entry) => {
                      const isActive = entry.id === (state.selectedBuildId ?? state.builds[0]?.id);
                      return (
                        <div
                          key={entry.id}
                          className={`build-list-item ${isActive ? "is-active" : ""}`}
                        >
                          <button
                            className="build-list-select"
                            onClick={() => actions.selectBuild(entry.id)}
                            type="button"
                          >
                            <strong>{entry.name}</strong>
                            <span>{formatBuildClass(entry)}</span>
                            {entry.sourceType === "random" && (
                              <span className="build-seed-chip">{entry.sourceValue}</span>
                            )}
                          </button>
                          {pendingDeleteId === entry.id ? (
                            <span className="eb-confirm">
                              <button
                                autoFocus
                                className="eb-link is-danger"
                                onClick={() => {
                                  actions.deleteBuild(entry.id);
                                  setPendingDeleteId(null);
                                }}
                                type="button"
                              >
                                {t("builds.confirmDelete")}
                              </button>
                              <button className="eb-link" onClick={() => setPendingDeleteId(null)} type="button">
                                {t("builds.cancelDelete")}
                              </button>
                            </span>
                          ) : (
                            <span className="eb-build-actions">
                              <button
                                className="build-list-reimport"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void runImport(() => actions.reimportBuild(entry.id));
                                }}
                                aria-label={t("builds.reimport")}
                                title={t("builds.reimport")}
                                type="button"
                              >
                                ↻
                              </button>
                              <button
                                className="build-list-copy"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  // For a challenge this copies its seed code, which is
                                  // exactly what someone else needs to play the same one.
                                  // React clears `currentTarget` once the handler returns.
                                  const btn = e.currentTarget;
                                  navigator.clipboard.writeText(entry.sourceValue).then(() => {
                                    btn.textContent = "✓";
                                    setTimeout(() => { btn.textContent = "⎘"; }, 1200);
                                  });
                                }}
                                title={
                                  entry.sourceType === "random"
                                    ? t("challenge.copySeed")
                                    : t("builds.copySource")
                                }
                                type="button"
                              >
                                ⎘
                              </button>
                              <button
                                className="build-list-delete"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPendingDeleteId(entry.id);
                                }}
                                aria-label={t("builds.delete")}
                                title={t("builds.delete")}
                                type="button"
                              >
                                ✕
                              </button>
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ));
              })()}
            </div>
          )}
        </section>

        {state.builds.length > 0 && (
          <section className="eb-side-section">
            <h2>{t("import.heading")}</h2>
            <ImportForm busy={isImporting} error={error} onImport={handleImport} />
          </section>
        )}

        {CHALLENGE_MODE_ENABLED && (
          <section className="sb-section">
            <div className="section-heading">
              <h2>{t("challenge.heading")}</h2>
              <span>{t("challenge.badge")}</span>
            </div>
            <div className="section-stack">
              <p className="subtle">{t("challenge.subtitle")}</p>
              <div className="difficulty-grid">
                {CHALLENGE_DIFFICULTIES.map((difficulty) => (
                  <button
                    className={`difficulty-chip is-${difficulty} ${
                      challengeDifficulty === difficulty ? "is-active" : ""
                    }`}
                    key={difficulty}
                    onClick={() => {
                      setChallengeDifficulty(difficulty);
                      setChallengeError("");
                    }}
                    type="button"
                  >
                    {t(DIFFICULTY_LABEL_KEYS[difficulty])}
                  </button>
                ))}
              </div>
              <p className="subtle difficulty-hint">{t(DIFFICULTY_HINT_KEYS[challengeDifficulty])}</p>

              <label className="field">
                <span className="field-label">{t("challenge.seedLabel")}</span>
                <input
                  className="build-filter"
                  onChange={(event) => {
                    setChallengeSeed(event.target.value);
                    setChallengeError("");
                  }}
                  placeholder={t("challenge.seedPlaceholder")}
                  type="text"
                  value={challengeSeed}
                />
              </label>

              {challengeError && <p className="error-copy">{challengeError}</p>}

              <div className="inline-actions">
                <button className="primary-button" onClick={handleRollChallenge} type="button">
                  {challengeSeed.trim() ? t("challenge.loadSeed") : t("challenge.rollButton")}
                </button>
              </div>
            </div>
          </section>
        )}

        <p className="sidebar-legal">{t("app.legal")}</p>
      </aside>

      <main className="eb-main">
        <header className="eb-header">
          <div className="eb-header-row">
            <div className="eb-title">
              <h1>{build ? build.name : t("start.heading")}</h1>
              {build && (
                <p>{[formatBuildClass(build), build.league].filter(Boolean).join(" · ")}</p>
              )}
            </div>
            <div className="eb-header-controls">
              {build && progress && (
                <>
                  {isPoe2Build(build) && (
                    <GameLogMenu
                      key={`log-${build.id}`}
                      linkedName={progress.character?.name}
                      onLink={(character) => actions.linkCharacter(build.id, character)}
                    />
                  )}
                  <LevelStepper
                    level={progress.playerLevel}
                    onChange={(level) => actions.setPlayerLevel(build.id, level)}
                  />
                  {build.pob && isPoe2Build(build) && <ExportMenu build={build} key={build.id} />}
                  <button className="eb-button is-primary" onClick={toggleOverlay} type="button">
                    {t("header.overlay")}
                  </button>
                </>
              )}
            <div className="header-tools" ref={panelRef}>
              {/* Shortcuts icon */}
              <button
                className={`tool-trigger${openPanel === "hotkeys" ? " is-active" : ""}`}
                onClick={() => setOpenPanel(openPanel === "hotkeys" ? null : "hotkeys")}
                type="button"
                aria-label={t("settings.hotkeys")}
                title={t("settings.hotkeys")}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="4" width="20" height="16" rx="2" />
                  <path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M8 16h8" />
                </svg>
              </button>

              {/* Language icon */}
              <button
                className={`tool-trigger${openPanel === "lang" ? " is-active" : ""}`}
                onClick={() => setOpenPanel(openPanel === "lang" ? null : "lang")}
                type="button"
                aria-label={t("settings.language")}
                title={t("settings.language")}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10A15.3 15.3 0 0 1 12 2z" />
                </svg>
              </button>

              {/* Opacity icon */}
              <button
                className={`tool-trigger${openPanel === "opacity" ? " is-active" : ""}`}
                onClick={() => setOpenPanel(openPanel === "opacity" ? null : "opacity")}
                type="button"
                aria-label={t("settings.overlayOpacity")}
                title={t("settings.overlayOpacity")}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 2v20M12 2a10 10 0 0 1 0 20" fill="currentColor" opacity="0.3" />
                </svg>
              </button>

              {/* Update icon */}
              <button
                className={`tool-trigger${openPanel === "update" ? " is-active" : ""}${updateVersion ? " has-badge" : ""}`}
                onClick={() => {
                  if (openPanel === "update") { setOpenPanel(null); return; }
                  setOpenPanel("update");
                  setUpdateCheckState("checking");
                  window.desktop?.updaterGetVersion().then(setCurrentVersion).catch(() => {});
                  window.desktop?.updaterCheck()
                    .catch(() => setUpdateCheckState("upToDate"));
                }}
                type="button"
                aria-label={t("update.check")}
                title={t("update.check")}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 5v10m0 0l-4-4m4 4l4-4" />
                  <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
                </svg>
                {updateVersion && <span className="tool-badge" />}
              </button>

              {/* Help icon */}
              <button
                className={`tool-trigger${openPanel === "help" ? " is-active" : ""}`}
                onClick={() => setOpenPanel(openPanel === "help" ? null : "help")}
                type="button"
                aria-label={t("help.title")}
                title={t("help.title")}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
              </button>

              {/* Dropdowns rendered via portal — see below */}
            </div>
            </div>
          </div>

          {build?.pob && (
            <LoadoutTrack onSelect={(specId) => actions.setPobTreeSpec(build.id, specId)} pob={build.pob} />
          )}

          {build && (
            <nav className="eb-tabs" aria-label={t("tabs.label")}>
              {getBuildTabs(build).map((tab) => (
                <button
                  aria-current={activeTab === tab ? "page" : undefined}
                  key={tab}
                  onClick={() => actions.setActiveTab(tab)}
                  type="button"
                >
                  {t(tab === "tree" && isPoe2Build(build) ? "tab.passives" : `tab.${tab}`)}
                </button>
              ))}
            </nav>
          )}
        </header>

        {/* Settings dropdowns — rendered via portal to escape header stacking context */}
        {openPanel && dropdownPos && createPortal(
          <div
            ref={dropdownRef}
            className={`settings-dropdown settings-dropdown--portal${openPanel === "help" ? " help-dropdown" : ""}`}
            style={{ top: dropdownPos.top, right: dropdownPos.right }}
          >
            {openPanel === "hotkeys" && (
              <>
                <span className="settings-section-title">{t("settings.hotkeys")}</span>
                <span className="settings-help">{t("settings.hotkeyHelp")}</span>
                {hotkeys && HOTKEY_ACTIONS.map(({ action, labelKey }) => (
                  <div className="settings-hotkey-row" key={action}>
                    <span>{t(labelKey)}</span>
                    <button
                      className={`hotkey-btn${recordingAction === action ? " is-recording" : ""}${
                        hotkeys.failed.includes(action) ? " is-conflicted" : ""
                      }`}
                      type="button"
                      title={hotkeys.failed.includes(action) ? t("settings.hotkeyConflict") : undefined}
                      onClick={() => setRecordingAction(recordingAction === action ? null : action)}
                    >
                      {recordingAction === action
                        ? t("settings.hotkeyPress")
                        : displayAccelerator(hotkeys.config[action] || "—")}
                    </button>
                  </div>
                ))}
                {hotkeys && hotkeys.failed.length > 0 && (
                  <span className="settings-help settings-help--warning">
                    {t("settings.hotkeyConflict")}
                  </span>
                )}
                {hotkeys && (
                  <button
                    className="hotkey-reset-btn"
                    type="button"
                    onClick={() => {
                      window.desktop
                        ?.resetHotkeys()
                        .then(setHotkeys)
                        .catch((err) => console.error("[Hotkeys] Could not reset:", err));
                    }}
                  >
                    {t("settings.hotkeyReset")}
                  </button>
                )}
              </>
            )}
            {openPanel === "lang" && (
              <>
                <span className="settings-section-title">{t("settings.language")}</span>
                {SUPPORTED_LOCALES.map((loc) => (
                  <button
                    className={`lang-option ${locale === loc.value ? "is-active" : ""}`}
                    key={loc.value}
                    onClick={() => {
                      setLocale(loc.value);
                      setOpenPanel(null);
                    }}
                    type="button"
                  >
                    <span className="lang-option-short">{LOCALE_SHORT[loc.value]}</span>
                    <span>{loc.label}</span>
                  </button>
                ))}
              </>
            )}
            {openPanel === "opacity" && (
              <>
                <span className="settings-section-title">{t("settings.overlayOpacity")}</span>
                <div className="opacity-slider-row">
                  <input
                    type="range"
                    className="opacity-slider"
                    min={20}
                    max={100}
                    step={5}
                    value={state.overlayOpacity}
                    onChange={(e) => actions.setOverlayOpacity(Number(e.target.value))}
                  />
                  <span className="opacity-value">{state.overlayOpacity}%</span>
                </div>
                <button className="hotkey-reset-btn" onClick={resetOverlayPosition} type="button">
                  {t("session.recenter")}
                </button>
              </>
            )}
            {openPanel === "help" && (
              <>
                <span className="settings-section-title">{t("help.title")}</span>
                <div className="help-step">
                  <span className="help-step-num">1</span>
                  <div>
                    <strong>{t("help.step1Title")}</strong>
                    <p>{t("help.step1Desc")}</p>
                  </div>
                </div>
                <div className="help-step">
                  <span className="help-step-num">2</span>
                  <div>
                    <strong>{t("help.step2Title")}</strong>
                    <p>{t("help.step2Desc")}</p>
                  </div>
                </div>
                <div className="help-step">
                  <span className="help-step-num">3</span>
                  <div>
                    <strong>{t("help.step3Title")}</strong>
                    <p>{t("help.step3Desc")}</p>
                  </div>
                </div>
                <hr className="settings-divider" />
                <div className="help-tip">
                  <strong>{t("help.tip")}</strong>
                  <p>{t("help.tipDesc")}</p>
                </div>
              </>
            )}
            {openPanel === "update" && (
              <>
                <span className="settings-section-title">{t("update.check")}</span>
                <div className="update-panel-body">
                  {updateReady ? (
                    <>
                      <p className="update-status is-ready">{t("update.ready", { version: updateVersion ?? "" })}</p>
                      <button
                        className="ghost-button update-action-btn"
                        onClick={() => window.desktop?.updaterInstall()}
                        type="button"
                      >
                        {t("update.installNow")}
                      </button>
                    </>
                  ) : updateProgress != null ? (
                    <>
                      <p className="update-status">{t("update.downloading", { percent: updateProgress })}</p>
                      <div className="update-progress-bar">
                        <div className="update-progress-fill" style={{ width: `${updateProgress}%` }} />
                      </div>
                    </>
                  ) : updateVersion ? (
                    <>
                      <p className="update-status is-available">{t("update.available", { version: updateVersion })}</p>
                      <button
                        className="ghost-button update-action-btn"
                        onClick={() => { setUpdateProgress(0); window.desktop?.updaterDownload(); }}
                        type="button"
                      >
                        {t("update.download")}
                      </button>
                    </>
                  ) : updateCheckState === "checking" ? (
                    <p className="update-status is-checking">{t("update.checking")}</p>
                  ) : updateCheckState === "upToDate" ? (
                    <p className="update-status is-ok">{t("update.upToDate")}</p>
                  ) : (
                    <p className="update-status">{t("update.check")}</p>
                  )}
                  {currentVersion && (
                    <p className="update-version-label">{t("update.currentVersion", { version: currentVersion })}</p>
                  )}
                </div>
              </>
            )}
          </div>,
          document.body,
        )}

        <div className="eb-content" key={`${build?.id}-${activeTab}`}>
          {!build || !progress || !currentStage ? (
            <section className="eb-start">
              <p>{t("start.description")}</p>
              <ImportForm busy={isImporting} error={error} large onImport={handleImport} />
            </section>
          ) : build.pob && isPoe2Build(build) ? (
            <Poe2TabContent
              activeTab={activeTab}
              currentStage={currentStage}
              notes={build.notes}
              onToggleChecklist={(itemId) => actions.toggleChecklist(build.id, itemId)}
              onTogglePin={(itemId) => actions.togglePin(build.id, itemId)}
              pinnedItems={pinnedItems}
              pob={build.pob}
              progress={progress}
            />
          ) : (
            <BuildTabContent
              activeTab={activeTab}
              build={build}
              currentStage={currentStage}
              onSetPobTreeSpec={(specId) => actions.setPobTreeSpec(build.id, specId)}
              onToggleChecklist={(itemId) => actions.toggleChecklist(build.id, itemId)}
              onTogglePin={(itemId) => actions.togglePin(build.id, itemId)}
              pinnedItems={pinnedItems}
              progress={progress}
            />
          )}
        </div>
      </main>
    </div>
  );
}
