/**
 * Follows the game's `Client.txt`: level-ups and zone changes. Read-only, and kept free of
 * Electron so it can be tested. The log also holds chat, so only lines of the exact shapes
 * below are used and nothing else leaves this module.
 */

import fs from "node:fs";
import path from "node:path";

export interface LogCharacter {
  name: string;
  /** As the game writes it. */
  className: string;
  level: number;
  /** Seen joining the player's area, which the game never logs for the player. */
  isPartyMember: boolean;
}

export interface LogArea {
  /** Game id such as `G1_town`. */
  id: string;
  level: number;
  /** Absent until the game has logged the display name. */
  name?: string;
}

export interface ClientLogStatus {
  path?: string;
  /** The user picked the file; otherwise it was found in a known folder. */
  isCustomPath: boolean;
  isFound: boolean;
  /** Last level-up first. */
  characters: LogCharacter[];
  area?: LogArea;
}

const POLL_INTERVAL_MS = 1000;
/** Without a log, look for a new install only now and then. */
const SEARCH_EVERY_POLLS = 30;
/** How much of an existing log is read to find the characters. */
const HISTORY_BYTES = 32 * 1024 * 1024;
const CHUNK_BYTES = 1024 * 1024;
/** A zone in a log that has been silent for longer belongs to a past session. */
const AREA_MAX_AGE_MS = 10 * 60 * 1000;

/* ── Lines ── */

// Every line starts with date, time, uptime and a code. Chat never has " : " right after the
// bracket followed by a name and nothing else, so a player cannot fake these in chat.
const PREFIX = String.raw`^\d{4}/\d\d/\d\d \d\d:\d\d:\d\d \d+ \w+ \[\w+ Client \d+\] `;
const LEVEL_UP = new RegExp(PREFIX + String.raw`: (\S+) \(([^()]+)\) is now level (\d{1,3})$`);
const JOINED = new RegExp(PREFIX + String.raw`: (\S+) has joined the area\.$`);
const AREA = new RegExp(PREFIX + String.raw`Generating level (\d+) area "([^"]+)" with seed \d+$`);
const AREA_NAME = new RegExp(PREFIX + String.raw`\[SCENE\] Set Source \[(.+)\]$`);
const NEW_SESSION = /^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d \*{5} LOG FILE OPENING \*{5}$/;
const TIMESTAMP = /^(\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d) /;
/** Written for the world map and loading screens. */
const NOT_A_ZONE = /^(?:\(null\)|\(unknown\)|Act \d+)$/;

export class ClientLogTracker {
  area?: LogArea;
  /** Local time of the last line that has one. */
  lastLineAt = 0;
  private characters = new Map<string, LogCharacter>();
  private joined = new Set<string>();

  /** Returns whether anything the app shows has changed. */
  read(line: string): boolean {
    const time = TIMESTAMP.exec(line);

    if (!time) return false;

    const [year, month, day, hour, minute, second] = time.slice(1).map(Number);
    this.lastLineAt = new Date(year, month - 1, day, hour, minute, second).getTime();

    const levelUp = LEVEL_UP.exec(line);

    if (levelUp) {
      const [, name, className, level] = levelUp;
      // Delete first: a Map keeps the order of the first insertion.
      this.characters.delete(name);
      this.characters.set(name, { name, className, level: Number(level), isPartyMember: this.joined.has(name) });
      return true;
    }

    const joined = JOINED.exec(line);

    if (joined) {
      const character = this.characters.get(joined[1]);
      this.joined.add(joined[1]);

      if (!character || character.isPartyMember) return false;

      this.characters.set(character.name, { ...character, isPartyMember: true });
      return true;
    }

    const area = AREA.exec(line);

    if (area) {
      this.area = { id: area[2], level: Number(area[1]) };
      return true;
    }

    const areaName = AREA_NAME.exec(line)?.[1];

    if (areaName && this.area && this.area.name !== areaName && !NOT_A_ZONE.test(areaName)) {
      this.area = { ...this.area, name: areaName };
      return true;
    }

    if (NEW_SESSION.test(line) && this.area) {
      this.area = undefined;
      return true;
    }

    return false;
  }

  listCharacters() {
    return [...this.characters.values()].reverse();
  }
}

/* ── File ── */

/** Hands out the complete lines added to a file since the last call. */
export class LogTail {
  private offset: number | undefined;
  private fileId: number | undefined;
  private rest: Buffer = Buffer.alloc(0);

  constructor(
    private readonly filePath: string,
    private readonly historyBytes = HISTORY_BYTES,
  ) {}

  /** Returns false when the file cannot be opened. */
  async read(onLine: (line: string) => void): Promise<boolean> {
    let file: fs.promises.FileHandle;

    try {
      // Opened anew each time, so the game can rename or delete its log. The size comes from
      // the open file: Windows updates the folder entry hours late.
      file = await fs.promises.open(this.filePath, "r");
    } catch {
      return false;
    }

    try {
      const { size, ino } = await file.stat();
      let skipsFirstLine = false;

      if (this.offset === undefined) {
        this.offset = Math.max(0, size - this.historyBytes);
        skipsFirstLine = this.offset > 0;
      } else if (size < this.offset || ino !== this.fileId) {
        // Emptied or replaced: everything in it is new.
        this.offset = 0;
        this.rest = Buffer.alloc(0);
      }

      this.fileId = ino;

      while (this.offset < size) {
        const chunk = Buffer.alloc(Math.min(CHUNK_BYTES, size - this.offset));
        const { bytesRead } = await file.read(chunk, 0, chunk.length, this.offset);

        if (bytesRead === 0) break;

        this.offset += bytesRead;
        // Split on bytes, so a character cut in half waits for its other half.
        const data = Buffer.concat([this.rest, chunk.subarray(0, bytesRead)]);
        const end = data.lastIndexOf(0x0a) + 1;
        const lines = data.toString("utf8", 0, end).split(/\r?\n/);
        this.rest = data.subarray(end);
        lines.pop();

        if (skipsFirstLine && end > 0) {
          lines.shift();
          skipsFirstLine = false;
        }

        lines.forEach(onLine);
      }

      return true;
    } finally {
      await file.close();
    }
  }
}

/* ── Where the log is ── */

/** Library folders from Steam's `libraryfolders.vdf`. */
export function parseSteamLibraries(vdf: string) {
  return [...vdf.matchAll(/"path"\s+"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1].replace(/\\(.)/g, "$1"));
}

function steamFolders(env: NodeJS.ProcessEnv, homeDir: string) {
  return process.platform === "win32"
    ? [env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)", env["ProgramFiles"] ?? "C:\\Program Files"].map((dir) =>
        path.join(dir, "Steam"),
      )
    : [path.join(homeDir, ".local", "share", "Steam"), path.join(homeDir, ".steam", "steam")];
}

/** Places to look. The game can sit in any Steam library, on any drive. */
export function clientLogCandidates(
  steamDirs: string[],
  programDirs: string[],
  readText: (filePath: string) => string | undefined,
) {
  const libraries = steamDirs.flatMap((dir) => [
    dir,
    ...parseSteamLibraries(readText(path.join(dir, "steamapps", "libraryfolders.vdf")) ?? ""),
  ]);

  return [
    ...new Set([
      ...libraries.map((dir) => path.join(dir, "steamapps", "common", "Path of Exile 2", "logs", "Client.txt")),
      // GGG's own launcher. Unverified: no such install was available.
      ...programDirs.map((dir) => path.join(dir, "Grinding Gear Games", "Path of Exile 2", "logs", "Client.txt")),
    ]),
  ];
}

export function findClientLog(env: NodeJS.ProcessEnv, homeDir: string): string | undefined {
  const readText = (filePath: string) => {
    try {
      return fs.readFileSync(filePath, "utf8");
    } catch {
      return undefined;
    }
  };
  const programDirs = [env["ProgramFiles(x86)"], env["ProgramFiles"]].filter((dir) => dir !== undefined);

  return clientLogCandidates(steamFolders(env, homeDir), programDirs, readText)
    .flatMap((candidate) => {
      const stats = fs.statSync(candidate, { throwIfNoEntry: false });
      return stats?.isFile() ? [{ candidate, changedAt: stats.mtimeMs }] : [];
    })
    .sort((left, right) => right.changedAt - left.changedAt)[0]?.candidate;
}

/* ── Watching ── */

export class ClientLogWatcher {
  private customPath?: string;
  private filePath?: string;
  private tail?: LogTail;
  private tracker = new ClientLogTracker();
  private isFound = false;
  private timer?: NodeJS.Timeout;
  private polls = 0;
  /** Counts calls of `watch`, so a read that was under way cannot report for the new file. */
  private run = 0;

  constructor(
    private readonly findPath: () => string | undefined,
    private readonly onChange: (status: ClientLogStatus) => void,
  ) {}

  /** Starts over with this file, or with the one found automatically. Resolves once it is read. */
  async watch(customPath?: string) {
    this.stop();
    this.customPath = customPath;
    this.filePath = undefined;
    this.tail = undefined;
    this.tracker = new ClientLogTracker();
    this.isFound = false;
    this.polls = 0;
    await this.poll(this.run);

    // The poll only reports changes, and a file that is not there changes nothing: the other
    // windows still show the file before.
    const status = this.status();
    this.onChange(status);
    return status;
  }

  stop() {
    this.run += 1;
    clearTimeout(this.timer);
  }

  status(): ClientLogStatus {
    return {
      path: this.filePath,
      isCustomPath: this.customPath !== undefined,
      isFound: this.isFound,
      characters: this.tracker.listCharacters(),
      area: this.tracker.area,
    };
  }

  private async poll(run: number) {
    let changed = false;

    try {
      if (!this.tail && this.polls % SEARCH_EVERY_POLLS === 0) {
        this.filePath = this.customPath ?? this.findPath();
        this.tail = this.filePath ? new LogTail(this.filePath) : undefined;
      }

      this.polls += 1;

      if (this.tail) {
        const { tracker } = this;
        const isFirstRead = !this.isFound;
        const isFound = await this.tail.read((line) => {
          changed = tracker.read(line) || changed;
        });

        if (run !== this.run) return;

        if (isFound && isFirstRead && Date.now() - tracker.lastLineAt > AREA_MAX_AGE_MS) {
          tracker.area = undefined;
        }

        changed ||= isFound !== this.isFound;
        this.isFound = isFound;

        // A log found automatically can move (another Steam library, a new install): look
        // for it again. A file the user chose stays.
        if (!isFound && this.customPath === undefined) this.tail = undefined;
      }
    } catch (error) {
      console.error("[ClientLog] Could not read the log:", error);
    }

    if (run !== this.run) return;

    this.timer = setTimeout(() => void this.poll(run), POLL_INTERVAL_MS);

    if (changed) this.onChange(this.status());
  }
}
