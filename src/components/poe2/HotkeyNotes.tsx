import { useState } from "react";
import { describeHotkeyProblem, HOTKEY_ACTIONS, hotkeyStatus, useHotkeyState } from "@/services/hotkey-state";
import { type TranslationKey, useI18n } from "@/i18n";

interface HotkeyNoteProps {
  action: HotkeyAction;
  /** Text with `{{key}}` for a working hotkey; without it only a problem is shown. */
  bound?: TranslationKey;
  /** Text for a hotkey another program holds, where there is more to say than the key is taken. */
  refused?: TranslationKey;
  unset?: TranslationKey;
}

/** Names the hotkey of an action, or says why it does nothing, just as the Hotkeys menu does. */
export function HotkeyNote({ action, bound, refused, unset }: HotkeyNoteProps) {
  const { t } = useI18n();
  const state = useHotkeyState();
  if (!state) return null;

  const hotkey = hotkeyStatus(state, action);
  if (hotkey.status === "unset") return unset ? <p className="eb-meta">{t(unset)}</p> : null;
  if (hotkey.status === "bound") return bound ? <p className="eb-meta">{t(bound, { key: hotkey.key })}</p> : null;

  const takenByOther = !hotkey.reason || hotkey.reason === "refused";
  return (
    <p className="eb-meta is-warning">
      {takenByOther && refused
        ? t(refused, { key: hotkey.key })
        : `${describeHotkeyProblem(t, hotkey.key, hotkey)} ${t("hotkeyProblem.pickOther")}`}
    </p>
  );
}

/** Main window: names every hotkey that does nothing, without the Hotkeys menu being open. */
export function HotkeyBanner({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { t } = useI18n();
  const state = useHotkeyState();
  const [hidden, setHidden] = useState("");
  const failed = state ? HOTKEY_ACTIONS.filter(({ action }) => state.failed.includes(action)) : [];
  // Hiding covers these problems only; another one brings the banner back.
  const signature = failed.map(({ action }) => `${action}=${state?.config[action]}`).join();
  if (!state || failed.length === 0 || hidden === signature) return null;

  return (
    <section className="eb-hotkey-banner" role="status">
      <p>
        <strong>{t("hotkeyProblem.banner")}</strong>{" "}
        {failed
          .map(({ action, labelKey }) => {
            const hotkey = hotkeyStatus(state, action);
            return hotkey.status === "unset" ? t(labelKey) : `${t(labelKey)} (${hotkey.key})`;
          })
          .join(", ")}
      </p>
      <button className="eb-button" onClick={onOpenMenu} type="button">
        {t("hotkeyProblem.openMenu")}
      </button>
      <button className="eb-link" onClick={() => setHidden(signature)} type="button">
        {t("hotkeyProblem.hide")}
      </button>
    </section>
  );
}
