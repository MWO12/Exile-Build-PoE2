import { useId, useState } from "react";
import type { Build } from "@/domain/models";
import { createPlannerExport, type PlannerExport } from "@/services/build-planner-export";
import { remoteErrorMessage } from "@/services/desktop-error";
import { getActivePobTreeSpec } from "@/services/pob-selectors";
import { sanitizePobInlineText } from "@/services/pob-display";
import { slotLabel } from "@/components/poe2/GearView";
import { NextFileSettings } from "@/components/poe2/NextFileSettings";
import { useI18n } from "@/i18n";

interface Result {
  target: "planner" | "file";
  files: string[];
  /** Over all exported loadouts; they share most of their passives. */
  skipped: PlannerExport["skipped"];
}

/** Writes loadouts as `.build` files for the in-game Build Planner. */
export function ExportMenu({ build }: { build: Build }) {
  const { t } = useI18n();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const specs = build.pob?.treeSpecs ?? [];
  const active = getActivePobTreeSpec(build.pob);

  const runExport = async (target: Result["target"], specIds: Array<string | undefined>) => {
    setBusy(true);
    setResult(null);
    setError("");

    try {
      if (!window.desktop?.exportBuildPlanner) throw new Error(t("planner.desktopRequired"));

      const exports = specIds.map((specId) => createPlannerExport(build, specId));
      const files = await window.desktop.exportBuildPlanner(
        target,
        exports.map((entry) => ({ name: entry.build.name, content: JSON.stringify(entry.build, null, 2) })),
      );

      // null: the user cancelled the dialog
      if (files) {
        setResult({
          target,
          files,
          skipped: {
            passives: [...new Set(exports.flatMap((entry) => entry.skipped.passives))],
            skills: [...new Set(exports.flatMap((entry) => entry.skipped.skills))],
            slots: [...new Set(exports.flatMap((entry) => entry.skipped.slots))],
          },
        });
      }
    } catch (caughtError) {
      setError(remoteErrorMessage(caughtError));
    } finally {
      setBusy(false);
    }
  };

  const skipped = result && [
    result.skipped.passives.length > 0 && t("planner.skippedPassives", { count: result.skipped.passives.length }),
    result.skipped.skills.length > 0 && t("planner.skippedSkills", { names: result.skipped.skills.join(", ") }),
    result.skipped.slots.length > 0 &&
      t("planner.skippedSlots", { names: result.skipped.slots.map((slot) => slotLabel(slot, t)).join(", ") }),
  ].filter(Boolean);

  return (
    <>
      <button className="eb-button eb-export-trigger" popoverTarget={id} type="button">
        {t("planner.export")}
      </button>
      <div
        className="eb-export"
        id={id}
        onToggle={(event) => {
          if (event.newState === "open") {
            setResult(null);
            setError("");
          }
        }}
        popover="auto"
      >
        <h2>{t("planner.heading")}</h2>
        {specs.length > 1 && active && (
          <p className="eb-meta">{t("planner.loadout", { title: sanitizePobInlineText(active.title) })}</p>
        )}
        <button
          className="eb-button is-primary"
          disabled={busy}
          onClick={() => void runExport("planner", [active?.id])}
          type="button"
        >
          {t("planner.send")}
        </button>
        {specs.length > 1 && (
          <button
            className="eb-button"
            disabled={busy}
            onClick={() => void runExport("planner", specs.map((spec) => spec.id))}
            type="button"
          >
            {t("planner.sendAll", { count: specs.length })}
          </button>
        )}
        <button
          className="eb-button"
          disabled={busy}
          onClick={() => void runExport("file", [active?.id])}
          type="button"
        >
          {t("planner.saveFile")}
        </button>
        <div aria-live="polite">
          {result && (
            <>
              <p className="eb-export-done">{t(result.target === "planner" ? "planner.sent" : "planner.saved")}</p>
              <ul>
                {result.files.map((file) => (
                  <li key={file}>{file}</li>
                ))}
              </ul>
              {result.target === "planner" && <p className="eb-meta">{t("planner.openInGame")}</p>}
              {skipped && skipped.length > 0 && (
                <div className="eb-hint">
                  <p>{t("planner.skipped")}</p>
                  <ul>
                    {skipped.map((line, index) => (
                      <li key={index}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
          {error && (
            <p className="eb-error" role="alert">
              {error}
            </p>
          )}
        </div>
        {/* Mounted while the menu is closed too: it keeps the "Next" file up to date. */}
        <NextFileSettings build={build} />
      </div>
    </>
  );
}
