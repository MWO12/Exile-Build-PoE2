import { Component, type PropsWithChildren, useState } from "react";
import { t } from "@/i18n";
import { STORAGE_KEY } from "@/store/app-store";

interface StoredBuild {
  index: number;
  id?: string;
  name?: string;
}

function readStored(): { builds: unknown[]; [key: string]: unknown } {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}");
    return { ...stored, builds: Array.isArray(stored?.builds) ? stored.builds : [] };
  } catch {
    return { builds: [] };
  }
}

const textOf = (build: unknown, key: "id" | "name") => {
  const value = (build as Record<string, unknown> | null)?.[key];
  return typeof value === "string" && value ? value : undefined;
};

function listStoredBuilds(): StoredBuild[] {
  return readStored().builds.map((build, index) => ({ index, id: textOf(build, "id"), name: textOf(build, "name") }));
}

/** Everything else in the stored state stays as it is; the store sorts it out on the next start. */
function deleteStoredBuild({ index, id }: StoredBuild) {
  const stored = readStored();
  const builds = stored.builds.filter((build, position) => (id ? textOf(build, "id") !== id : position !== index));
  const progress = { ...(stored.progressByBuildId as Record<string, unknown> | undefined) };
  if (id) delete progress[id];

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...stored, builds, progressByBuildId: progress }));
}

/** Works on localStorage alone, since the state of the store is what may have caused the crash. */
function CrashScreen({ onReload }: { onReload: () => void }) {
  const [builds] = useState(listStoredBuilds);
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);

  return (
    <main className="eb-crash" role="alert">
      <h1>{t("crash.heading")}</h1>
      <p>{t("crash.text")}</p>
      <button className="eb-button is-primary" onClick={onReload} type="button">
        {t("crash.reload")}
      </button>
      {builds.length > 0 && (
        <ul>
          {builds.map((build) => (
            <li key={build.index}>
              <span>{build.name ?? t("crash.unnamedBuild")}</span>
              {pendingIndex === build.index ? (
                <span className="eb-confirm">
                  <button
                    autoFocus
                    className="eb-link is-danger"
                    onClick={() => {
                      deleteStoredBuild(build);
                      onReload();
                    }}
                    type="button"
                  >
                    {t("builds.confirmDelete")}
                  </button>
                  <button className="eb-link" onClick={() => setPendingIndex(null)} type="button">
                    {t("builds.cancelDelete")}
                  </button>
                </span>
              ) : (
                <button className="eb-button" onClick={() => setPendingIndex(build.index)} type="button">
                  {t("builds.delete")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

type Props = PropsWithChildren<{
  windowKind: "main" | "overlay" | "item-check";
  onReload?: () => void;
}>;

/** Without it React removes everything after an error, and the window stays empty on every start. */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidMount() {
    window.addEventListener("storage", this.handleStorage);
  }

  componentWillUnmount() {
    window.removeEventListener("storage", this.handleStorage);
  }

  /** The overlay has no buttons for this: it tries again once the main window has changed the builds. */
  private handleStorage = (event: StorageEvent) => {
    if (this.state.failed && this.props.windowKind === "overlay" && event.key === STORAGE_KEY) {
      this.setState({ failed: false });
    }
  };

  render() {
    const { children, windowKind, onReload = () => window.location.reload() } = this.props;

    if (!this.state.failed) return children;
    if (windowKind === "main") return <CrashScreen onReload={onReload} />;
    if (windowKind === "item-check") return null;

    return (
      <div className="overlay-route">
        <p className="overlay-empty">{t("crash.overlay")}</p>
      </div>
    );
  }
}
