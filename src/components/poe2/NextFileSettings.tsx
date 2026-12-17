import { useEffect, useMemo, useState } from "react";
import type { Build } from "@/domain/models";
import { createNextPlannerFile, MAX_NEXT_COUNT, nextFileName } from "@/services/build-planner-export";
import { remoteErrorMessage } from "@/services/desktop-error";
import { buildPassivePlan } from "@/services/passive-plan";
import { useAppStore } from "@/store/app-store";
import { useI18n } from "@/i18n";

/** Taking several points in a row writes the file once. */
const WRITE_DELAY_MS = 600;

/**
 * Keeps `<Build> - Next.build` in the Build Planner folder in step with the next passives (P8):
 * after a step, a level-up that moves the counter, a loadout switch or a change of the locale.
 * Runs in the main window only (the export menu lives there), so two windows never race.
 */
export function useNextPlannerFile(build: Build) {
  const { state } = useAppStore();
  const { t } = useI18n();
  const [result, setResult] = useState<NextPlannerFileResult | null>(null);
  const [error, setError] = useState("");
  const passiveSteps = state.progressByBuildId[build.id]?.passiveSteps;
  const { count, writeNextFile } = state.nextPassive;
  const plan = useMemo(() => (build.pob ? buildPassivePlan(build.pob) : undefined), [build.pob]);
  const content = useMemo(() => {
    if (!writeNextFile || !plan) return null;
    const file = createNextPlannerFile(build, passiveSteps, count, { plan, translate: t });
    return JSON.stringify(file.build, null, 2);
  }, [build, count, passiveSteps, plan, t, writeNextFile]);

  useEffect(() => {
    const write = window.desktop?.writeNextPlannerFile;
    if (!content || !write) return;

    let isCurrent = true;
    const timer = window.setTimeout(() => {
      write(content).then(
        (written) => {
          if (!isCurrent) return;
          setResult(written);
          setError("");
        },
        (caughtError: unknown) => {
          if (isCurrent) setError(remoteErrorMessage(caughtError));
        },
      );
    }, WRITE_DELAY_MS);

    return () => {
      isCurrent = false;
      window.clearTimeout(timer);
    };
  }, [content]);

  return { result: writeNextFile ? result : null, error: writeNextFile ? error : "" };
}

/** Settings of the "Next" file, inside the export menu. */
export function NextFileSettings({ build }: { build: Build }) {
  const { state, actions } = useAppStore();
  const { t } = useI18n();
  const { result, error } = useNextPlannerFile(build);
  const [isConfirming, setConfirming] = useState(false);
  const [removal, setRemoval] = useState("");
  const { count, writeNextFile } = state.nextPassive;
  const canWrite = Boolean(window.desktop?.writeNextPlannerFile);

  const remove = async () => {
    setConfirming(false);

    try {
      const removed = await window.desktop!.removeNextPlannerFile(nextFileName(build));
      setRemoval(
        removed.status === "removed"
          ? t("nextFile.removed", { file: removed.fileName })
          : removed.status === "foreign"
            ? t("nextFile.foreign", { file: removed.fileName })
            : t("nextFile.missing"),
      );
    } catch (caughtError) {
      setRemoval(remoteErrorMessage(caughtError));
    }
  };

  if (!canWrite || !build.pob) return null;

  return (
    <section className="eb-next-file">
      <h3>{t("nextFile.heading")}</h3>
      <label className="eb-next-toggle">
        <input
          checked={writeNextFile}
          onChange={(event) => {
            setRemoval("");
            actions.setNextPassiveSettings({ writeNextFile: event.target.checked });
          }}
          type="checkbox"
        />
        <span>{t("nextFile.write")}</span>
      </label>
      <label className="eb-next-count">
        <span>{t("nextFile.count")}</span>
        <select
          onChange={(event) => actions.setNextPassiveSettings({ count: Number(event.target.value) })}
          value={count}
        >
          {Array.from({ length: MAX_NEXT_COUNT }, (_, index) => index + 1).map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <p className="eb-meta">{t("nextFile.explain", { name: nextFileName(build) })}</p>
      <p className="eb-meta">{t("nextFile.reload")}</p>
      <div aria-live="polite">
        {result && (
          <p className={result.status === "foreign" ? "eb-error" : "eb-meta"}>
            {t(result.status === "foreign" ? "nextFile.foreign" : "nextFile.written", { file: result.fileName })}
          </p>
        )}
        {error && (
          <p className="eb-error" role="alert">
            {error}
          </p>
        )}
        {removal && <p className="eb-meta">{removal}</p>}
      </div>
      {/* While writing is on, a deleted file would come straight back. */}
      {!writeNextFile &&
        (isConfirming ? (
          <div className="eb-log-actions">
            <span>{t("nextFile.removeConfirm", { file: `${nextFileName(build)}.build` })}</span>
            <button className="eb-link" onClick={() => void remove()} type="button">
              {t("nextFile.removeYes")}
            </button>
            <button className="eb-link" onClick={() => setConfirming(false)} type="button">
              {t("nextFile.removeNo")}
            </button>
          </div>
        ) : (
          <div className="eb-log-actions">
            <button
              className="eb-link"
              onClick={() => {
                setRemoval("");
                setConfirming(true);
              }}
              type="button"
            >
              {t("nextFile.remove")}
            </button>
          </div>
        ))}
    </section>
  );
}
