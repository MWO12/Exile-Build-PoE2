/**
 * Follows the game's `Client.txt`: level-ups, zone changes and passive points. Read-only, and
 * kept free of Electron so it can be tested. The log also holds chat, so only lines of the exact
 * shapes below are used and nothing else leaves this module.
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

/**
 * A passive the player allocated or refunded (P8). The game logs these for the own character
 * only, and only the change, nothing at login.
 */
export interface LogPassiveEvent {
  /**
   * Grows with every event, also across app starts and files: the start of the reading in ms
   * × 1000 plus a count. The app applies each event once by remembering the last one.
   */
  seq: number;
  allocated: boolean;
  /** The node's `sid` in tree.json; trailing underscores belong to it. */
  id: string;
  name: string;
  /** The own character that levelled up last before the event, if the log named one yet. */
  character?: string;
}

/** Passive points from quest rewards, counted per character over the whole log that was read. */
export interface LogQuestPoints {
  passive: number;
  weaponSet: number;
}

export interface ClientLogStatus {
  path?: string;
  /** The user picked the file; otherwise it was found in a known folder. */
  isCustomPath: boolean;
  isFound: boolean;
  /** Last level-up first. */
  characters: LogCharacter[];
  area?: LogArea;
  /** Passive events written since the app started reading, oldest first, at most the last 50. */
  passiveEvents: LogPassiveEvent[];
  /** Keyed by character name; history counts too. */
  questPoints: Record<string, LogQuestPoints>;
}

const POLL_INTERVAL_MS = 1000;
/** Without a log, look for a new install only now and then. */
const SEARCH_EVERY_POLLS = 30;
/** How much of an existing log is read to find the characters. */
const HISTORY_BYTES = 32 * 1024 * 1024;
const CHUNK_BYTES = 1024 * 1024;
/** A zone in a log that has been silent for longer belongs to a past session. */
const AREA_MAX_AGE_MS = 10 * 60 * 1000;
/** Passive events handed to the app; it polls every second, so a few are plenty. */
const PASSIVE_EVENTS_KEPT = 50;
/** Attribute passives log the same line two or three times within seconds. */
const PASSIVE_REPEAT_MS = 10 * 1000;

/* ── Lines ── */

// Every line starts with date, time, uptime and a code. Chat never has " : " right after the
// bracket followed by a name and nothing else, so a player cannot fake these in chat.
const PREFIX = String.raw`^\d{4}/\d\d/\d\d \d\d:\d\d:\d\d \d+ \w+ \[\w+ Client \d+\] `;
const LEVEL_UP = new RegExp(PREFIX + String.raw`: (\S+) \(([^()]+)\) is now level (\d{1,3})$`);
const JOINED = new RegExp(PREFIX + String.raw`: (\S+) has joined the area\.$`);
const AREA = new RegExp(PREFIX + String.raw`Generating level (\d+) area "([^"]+)" with seed \d+$`);
const AREA_NAME = new RegExp(PREFIX + String.raw`\[SCENE\] Set Source \[(.+)\]$`);
// Chat puts a sender and a colon right after the bracket, so it cannot fake these either.
const PASSIVE = new RegExp(PREFIX + String.raw`Successfully (allocated|unallocated) passive skill id: ([^\s,]+), name: (.+)$`);
const QUEST_POINTS = new RegExp(PREFIX + String.raw`: You have received (\d{1,2}) (Weapon Set )?Passive Skill Points?\.$`);
const NEW_SESSION = /^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d \*{5} LOG FILE OPENING \*{5}$/;
const TIMESTAMP = /^(\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d) /;
/** Written for the world map and loading screens. */
const NOT_A_ZONE = /^(?:\(null\)|\(unknown\)|Act \d+)$/;

export class ClientLogTracker {
  area?: LogArea;
  /** Local time of the last line that has one. */
  lastLineAt = 0;
  /**
   * Set once the history is read. Before that, passive events are not kept: they happened
   * before the app ran and must not move the step counter again.
   */
  isLive = false;
  readonly passiveEvents: LogPassiveEvent[] = [];
  readonly questPoints: Record<string, LogQuestPoints> = {};
  private characters = new Map<string, LogCharacter>();
  private joined = new Set<string>();
  private lastPassiveAt = 0;

  constructor(private nextSeq = Date.now() * 1000) {}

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

    const passive = PASSIVE.exec(line);

    if (passive) {
      if (!this.isLive) return false;

      const [, change, id, name] = passive;
      const allocated = change === "allocated";
      const last = this.passiveEvents.at(-1);
      const isRepeat =
        last?.id === id && last.allocated === allocated && this.lastLineAt - this.lastPassiveAt < PASSIVE_REPEAT_MS;
      this.lastPassiveAt = this.lastLineAt;

      if (isRepeat) return false;

      this.passiveEvents.push({ seq: this.nextSeq++, allocated, id, name, character: this.ownCharacter() });
      if (this.passiveEvents.length > PASSIVE_EVENTS_KEPT) this.passiveEvents.shift();
      return true;
    }

    const questPoints = QUEST_POINTS.exec(line);

    if (questPoints) {
      const character = this.ownCharacter();
      if (!character) return false;

      const points = (this.questPoints[character] ??= { passive: 0, weaponSet: 0 });
      points[questPoints[2] ? "weaponSet" : "passive"] += Number(questPoints[1]);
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

  /**
   * The log never names the player's character outright. The last one to level up that was not
   * seen joining the area is the best guess; switching characters without a level-up fools it.
   */
  private ownCharacter() {
    return this.listCharacters().find((character) => !character.isPartyMember)?.name;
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
      passiveEvents: [...this.tracker.passiveEvents],
      questPoints: structuredClone(this.tracker.questPoints),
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

        tracker.isLive ||= isFound;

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
