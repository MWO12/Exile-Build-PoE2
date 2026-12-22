import { useId, useState } from "react";
import { formatZone, useClientLog } from "@/services/client-log";
import { remoteErrorMessage } from "@/services/desktop-error";
import { useI18n } from "@/i18n";

interface GameLogMenuProps {
  linkedName?: string;
  onLink: (character: LogCharacter | null) => void;
}

/** Links the build to a character in the game's log, whose level-ups then set the level. */
export function GameLogMenu({ linkedName, onLink }: GameLogMenuProps) {
  const { t } = useI18n();
  const id = useId();
  const { status, setStatus } = useClientLog();
  const [error, setError] = useState("");
  const zone = formatZone(status?.area);
  const characters = [...(status?.characters ?? [])].sort(
    (left, right) => Number(left.isPartyMember) - Number(right.isPartyMember),
  );
  // A linked character can be missing: another log, or too far back in this one.
  const isLinkedListed = characters.some((character) => character.name === linkedName);

  const changeFile = async (change: () => Promise<ClientLogStatus>) => {
    setError("");

    try {
      setStatus(await change());
    } catch (caughtError) {
      setError(remoteErrorMessage(caughtError));
    }
  };

  return (
    <>
      <button
        className={`eb-button eb-log-trigger${linkedName ? " is-linked" : ""}`}
        popoverTarget={id}
        title={t("gameLog.heading")}
        type="button"
      >
        <span>{linkedName ?? t("gameLog.follow")}</span>
      </button>
      <div className="eb-export eb-log" id={id} popover="auto">
        <h2>{t("gameLog.heading")}</h2>
        {!status && <p>{t("gameLog.desktopRequired")}</p>}
        {status?.isFound && (
          <>
            <p className="eb-meta">{t("gameLog.explain")}</p>
            {characters.length === 0 && <p className="eb-hint">{t("gameLog.empty")}</p>}
          </>
        )}
        {status && (characters.length > 0 || linkedName) && (
          <fieldset aria-label={t("gameLog.heading")}>
            <label>
              <input checked={!linkedName} name={id} onChange={() => onLink(null)} type="radio" />
              <span>{t("gameLog.none")}</span>
            </label>
            {linkedName && !isLinkedListed && (
              <label>
                <input checked name={id} readOnly type="radio" />
                <span className="eb-log-name">{linkedName}</span>
              </label>
            )}
            {characters.map((character) => (
              <label key={character.name}>
                <input
                  checked={character.name === linkedName}
                  name={id}
                  onChange={() => onLink(character)}
                  type="radio"
                />
                <span className="eb-log-name">{character.name}</span>
                <span className="eb-meta">
                  {t("gameLog.character", { className: character.className, level: character.level })}
                  {character.isPartyMember && ` · ${t("gameLog.partyMember")}`}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {status?.isFound && zone && <p>{t("gameLog.zone", { zone })}</p>}
        {status && (
          <div>
            {!status.isFound && (
              <p className="eb-hint">{t(status.isCustomPath ? "gameLog.missingCustom" : "gameLog.missing")}</p>
            )}
            {status.path && (
              <p className="eb-meta">
                {status.isFound && `${t("gameLog.file")}: `}
                {status.path}
              </p>
            )}
            <div className="eb-log-actions">
              <button className="eb-link" onClick={() => void changeFile(window.desktop!.chooseClientLog)} type="button">
                {t("gameLog.choose")}
              </button>
              {status.isCustomPath && (
                <button className="eb-link" onClick={() => void changeFile(window.desktop!.findClientLog)} type="button">
                  {t("gameLog.find")}
                </button>
              )}
            </div>
          </div>
        )}
        {error && (
          <p className="eb-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </>
  );
}
