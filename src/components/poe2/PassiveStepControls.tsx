import { useId, useMemo } from "react";
import { type PlanTrackId, trackLength } from "@/services/passive-plan";
import { planOf, suggestPassiveSteps } from "@/services/passive-progress";
import { useClientLog } from "@/services/client-log";
import { weaponSetName } from "@/services/pob2-view";
import { useAppStore } from "@/store/app-store";
import { getSelectedBuild } from "@/store/selectors";
import { useI18n } from "@/i18n";

/**
 * P8: how many passive points of the plan the player has taken, per track. Moved by hand, by
 * hotkey (main tree) or by allocations in the game's log; the level only makes a suggestion.
 */
export function PassiveStepControls() {
  const { t } = useI18n();
  const id = useId();
  const { state, actions } = useAppStore();
  const { status } = useClientLog();
  const build = getSelectedBuild(state);
  const progress = build && state.progressByBuildId[build.id];
  const pob = build?.pob;
  const plan = useMemo(() => pob && planOf(pob), [pob]);

  if (!build || !progress || !plan || plan.tracks.length === 0) return null;

  const steps = progress.passiveSteps ?? {};
  const loggedQuestPoints = (progress.character && status?.questPoints?.[progress.character.name]?.passive) ?? 0;
  const questPoints = progress.passiveQuestPoints ?? loggedQuestPoints;
  const mainLength = trackLength(plan, "main");
  const suggestion = Math.min(mainLength, suggestPassiveSteps(progress.playerLevel, questPoints));
  const { passiveLog } = progress;
  // A step set by hand since then makes the note stale.
  const logNote = passiveLog && steps[passiveLog.track] === passiveLog.steps ? passiveLog : undefined;

  const trackName = (track: PlanTrackId) =>
    track === "main"
      ? t("passiveSteps.main")
      : track === "asc"
        ? t("passives.ascendancy")
        : t("passiveSteps.set", { set: weaponSetName(Number(track.slice(3))) });

  return (
    <section aria-label={t("passiveSteps.heading")} className="eb-steps">
      {plan.tracks.map(({ id: track, steps: list }) => {
        const done = Math.min(list.length, steps[track] ?? 0);

        return (
          <div className="eb-steps-track" key={track}>
            <span className="eb-steps-name">{trackName(track)}</span>
            <strong className="eb-steps-count">{t("passiveSteps.count", { done, total: list.length })}</strong>
            <button
              className="eb-button"
              disabled={done === 0}
              onClick={() => actions.stepPassive(build.id, track, -1)}
              type="button"
            >
              {t("passiveSteps.back")}
            </button>
            <button
              className={`eb-button${track === "main" ? " is-primary" : ""}`}
              disabled={done >= list.length}
              onClick={() => actions.stepPassive(build.id, track, 1)}
              type="button"
            >
              {t("passiveSteps.taken")}
            </button>
          </div>
        );
      })}

      {mainLength > 0 && (
        <div className="eb-steps-suggestion">
          {suggestion !== Math.min(mainLength, steps.main ?? 0) && (
            <p className="eb-meta">
              {t("passiveSteps.suggestion", { step: suggestion })}{" "}
              <button
                className="eb-link"
                onClick={() => actions.setPassiveSteps(build.id, "main", suggestion)}
                type="button"
              >
                {t("passiveSteps.apply")}
              </button>
            </p>
          )}
          <label className="eb-meta" htmlFor={id}>
            {t("passiveSteps.questPoints")}
          </label>
          <input
            className="eb-steps-quest"
            id={id}
            max={99}
            min={0}
            onChange={(event) =>
              actions.setPassiveQuestPoints(
                build.id,
                event.target.value === "" ? undefined : Number(event.target.value),
              )
            }
            placeholder={String(loggedQuestPoints)}
            title={t("passiveSteps.questPointsHint", { count: loggedQuestPoints })}
            type="number"
            value={progress.passiveQuestPoints ?? ""}
          />
        </div>
      )}

      {logNote && (
        <p className="eb-meta">
          {t(logNote.allocated ? "passiveSteps.logAllocated" : "passiveSteps.logRefunded", {
            name: logNote.name,
            step: logNote.steps,
          })}
        </p>
      )}
      {status && !progress.character && <p className="eb-meta">{t("passiveSteps.logLinked")}</p>}
    </section>
  );
}
