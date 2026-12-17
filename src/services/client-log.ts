import { useEffect, useState } from "react";

/** What the main process read from the game's `Client.txt`; undefined outside the desktop app. */
export function useClientLog() {
  const [status, setStatus] = useState<ClientLogStatus>();

  useEffect(() => {
    const { desktop } = window;

    if (!desktop?.onClientLog) return;

    let isCurrent = true;
    let hasNews = false;
    const unsubscribe = desktop.onClientLog((next) => {
      hasNews = true;
      setStatus(next);
    });

    desktop
      .getClientLog()
      // A change that arrived in the meantime is newer than this answer.
      .then((initial) => isCurrent && !hasNews && setStatus(initial))
      .catch((error) => console.error("[ClientLog] Could not read the status:", error));

    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, []);

  return { status, setStatus };
}

/** Towns carry a level in the log that the game itself does not show. */
export function formatZone(area: ClientLogStatus["area"]) {
  if (!area?.name) return undefined;

  return area.id.endsWith("_town") ? area.name : `${area.name} (${area.level})`;
}
