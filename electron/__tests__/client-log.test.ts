import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClientLogTracker, ClientLogWatcher, clientLogCandidates, LogTail, parseSteamLibraries } from "../client-log";

/** Line shapes from a real log of 2026-12-15, names replaced. */
const info = (text: string) => `2026/12/15 10:55:30 8426734 3ef23181 [INFO Client 26012] ${text}`;
const levelUp = (name: string, level: number, className = "Witch") =>
  info(`: ${name} (${className}) is now level ${level}`);
const area = (id: string, level: number) =>
  `2026/12/15 11:14:29 9565500 2caa05ff [DEBUG Client 26012] Generating level ${level} area "${id}" with seed 1`;
const scene = (name: string) => info(`[SCENE] Set Source [${name}]`);
/** Passive lines of the owner's log of 2026-12-17; only the time differs. */
const passive = (id: string, name: string, allocated = true, time = "10:55:30") =>
  `2026/12/15 ${time} 1201605671 f4ab40f7 [INFO Client 137696] Successfully ${allocated ? "allocated" : "unallocated"} passive skill id: ${id}, name: ${name}`;
const questPoints = (weaponSet = false) => info(`: You have received 2 ${weaponSet ? "Weapon Set " : ""}Passive Skill Points.`);

const track = (...lines: string[]) => {
  const tracker = new ClientLogTracker();
  lines.forEach((line) => tracker.read(line));
  return tracker;
};

describe("ClientLogTracker", () => {
  it("keeps the last level of each character, last level-up first", () => {
    const tracker = track(levelUp("Aria", 17), levelUp("Bram", 4, "Warrior"), levelUp("Aria", 18));

    expect(tracker.listCharacters()).toEqual([
      { name: "Aria", className: "Witch", level: 18, isPartyMember: false },
      { name: "Bram", className: "Warrior", level: 4, isPartyMember: false },
    ]);
  });

  it("recognises party members, whether they join before or after their level-up", () => {
    const joined = (name: string) => info(`: ${name} has joined the area.`);
    const tracker = track(joined("Bram"), levelUp("Bram", 4), levelUp("Cleo", 5), joined("Cleo"), levelUp("Aria", 6));

    expect(tracker.listCharacters().map(({ name, isPartyMember }) => [name, isPartyMember])).toEqual([
      ["Aria", false],
      ["Cleo", true],
      ["Bram", true],
    ]);
  });

  it("ignores chat that imitates a level-up", () => {
    const fake = ": Aria (Witch) is now level 99";
    const tracker = track(
      ...["Bram", "#Bram", "$<GUILD> Bram", "%Bram", "&Bram", "@From Bram"].map((sender) => info(`${sender}: ${fake}`)),
      info(`Bram: ${levelUp("Aria", 99)}`),
      info(`${fake} lol`),
    );

    expect(tracker.listCharacters()).toEqual([]);
  });

  it("names the zone and is not confused by loading screens and the world map", () => {
    const tracker = track(area("G1_15", 15), scene("(null)"), scene("Ogham Manor"), scene("Act 1"), scene("(unknown)"));
    expect(tracker.area).toEqual({ id: "G1_15", level: 15, name: "Ogham Manor" });

    tracker.read(area("G1_town", 15));
    expect(tracker.area).toEqual({ id: "G1_town", level: 15 });

    tracker.read("2026/12/15 18:52:25 ***** LOG FILE OPENING *****");
    expect(tracker.area).toBeUndefined();
  });

  describe("passive points", () => {
    const live = (...lines: string[]) => {
      const tracker = new ClientLogTracker(100);
      tracker.isLive = true;
      lines.forEach((line) => tracker.read(line));
      return tracker;
    };

    it("keeps allocations once live, with the own character and a growing number", () => {
      const tracker = live(
        levelUp("Aria", 17),
        passive("spells18", "Spell Damage"),
        passive("energy_shield_recovery30__", "Energy Shield Delay"),
        passive("spell_suppression11+", "Attribute", false),
      );

      expect(tracker.passiveEvents).toEqual([
        { seq: 100, allocated: true, id: "spells18", name: "Spell Damage", character: "Aria" },
        { seq: 101, allocated: true, id: "energy_shield_recovery30__", name: "Energy Shield Delay", character: "Aria" },
        { seq: 102, allocated: false, id: "spell_suppression11+", name: "Attribute", character: "Aria" },
      ]);
    });

    it("does not keep the history read at the start", () => {
      const tracker = track(levelUp("Aria", 17), passive("spells18", "Spell Damage"));

      expect(tracker.passiveEvents).toEqual([]);
      tracker.isLive = true;
      expect(tracker.read(passive("spells15", "Spell Damage"))).toBe(true);
      expect(tracker.passiveEvents.map(({ id }) => id)).toEqual(["spells15"]);
    });

    it("counts a repeated attribute line once, but not a later or opposite one", () => {
      const tracker = live(
        passive("intelligence16", "Attribute", true, "16:39:09"),
        passive("intelligence16", "Attribute", true, "16:39:13"),
        passive("intelligence16", "Attribute", true, "16:39:15"),
        passive("intelligence16", "Attribute", false, "16:39:20"),
        passive("intelligence16", "Attribute", true, "16:39:22"),
        passive("intelligence16", "Attribute", true, "16:45:00"),
      );

      expect(tracker.passiveEvents.map(({ allocated }) => allocated)).toEqual([true, false, true, true]);
    });

    it("leaves the character open before a level-up and skips party members", () => {
      const joined = (name: string) => info(`: ${name} has joined the area.`);
      const tracker = live(passive("spells18", "Spell Damage"), levelUp("Aria", 5), joined("Bram"), levelUp("Bram", 9));
      tracker.read(passive("spells15", "Spell Damage"));

      expect(tracker.passiveEvents.map(({ character }) => character)).toEqual([undefined, "Aria"]);
    });

    it("keeps the last 50 events", () => {
      const tracker = live(...Array.from({ length: 60 }, (_, index) => passive(`spells${index}`, "Spell Damage")));

      expect(tracker.passiveEvents).toHaveLength(50);
      expect(tracker.passiveEvents[0]).toMatchObject({ seq: 110, id: "spells10" });
    });

    it("counts quest points per character, from the history too", () => {
      const tracker = track(
        questPoints(),
        levelUp("Aria", 20),
        questPoints(),
        questPoints(true),
        levelUp("Bram", 30, "Warrior"),
        questPoints(),
        levelUp("Aria", 21),
        questPoints(),
      );

      expect(tracker.questPoints).toEqual({ Aria: { passive: 4, weaponSet: 2 }, Bram: { passive: 2, weaponSet: 0 } });
    });

    it("ignores chat that imitates passive lines", () => {
      const tracker = live(
        levelUp("Aria", 20),
        ...["Bram", "#Bram", "@From Bram", "%Bram"].flatMap((sender) => [
          info(`${sender}: Successfully allocated passive skill id: spells18, name: Spell Damage`),
          info(`${sender}: : You have received 2 Passive Skill Points.`),
          info(`${sender}: You have received 2 Passive Skill Points.`),
        ]),
        info("Successfully allocated passive skill id: spells18, name: Spell Damage"),
      );

      expect(tracker.passiveEvents).toHaveLength(1);
      expect(tracker.questPoints).toEqual({});
    });
  });

  it("reports only what changes the display", () => {
    const tracker = track(area("G1_15", 15), scene("Ogham Manor"));

    expect(tracker.read(scene("Ogham Manor"))).toBe(false);
    expect(tracker.read(info("Connected to somewhere in 5ms."))).toBe(false);
    expect(tracker.read("")).toBe(false);
    expect(tracker.read(scene("Clearfell"))).toBe(true);
  });
});

describe("files", () => {
  let dir: string;
  let log: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "client-log-"));
    log = path.join(dir, "Client.txt");
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const readAll = async (tail: LogTail) => {
    const lines: string[] = [];
    const isFound = await tail.read((line) => lines.push(line));
    return isFound ? lines : undefined;
  };

  it("hands out complete lines only, also when a character is cut in half", async () => {
    const tail = new LogTail(log);
    const name = Buffer.from("Zoë\r\n");

    expect(await readAll(tail)).toBeUndefined();
    fs.writeFileSync(log, "one\r\ntwo\r\nthr");
    expect(await readAll(tail)).toEqual(["one", "two"]);
    fs.appendFileSync(log, Buffer.concat([Buffer.from("ee\r\n"), name.subarray(0, 3)]));
    expect(await readAll(tail)).toEqual(["three"]);
    expect(await readAll(tail)).toEqual([]);
    fs.appendFileSync(log, name.subarray(3));
    expect(await readAll(tail)).toEqual(["Zoë"]);
  });

  it("reads lines across chunks", async () => {
    const lines = Array.from({ length: 60_000 }, (_, index) => `line ${index} ${"x".repeat(index % 50)}`);
    fs.writeFileSync(log, `${lines.join("\n")}\n`);

    expect(fs.statSync(log).size).toBeGreaterThan(2 * 1024 * 1024);
    expect(await readAll(new LogTail(log))).toEqual(lines);
  });

  it("starts near the end of a long log, at a whole line", async () => {
    fs.writeFileSync(log, "first\nsecond\nthird\n");
    expect(await readAll(new LogTail(log, 10))).toEqual(["third"]);
  });

  it("starts over when the log is emptied or replaced", async () => {
    const tail = new LogTail(log);
    fs.writeFileSync(log, "old line\nunfinished");
    await readAll(tail);
    fs.writeFileSync(log, "new\n");
    expect(await readAll(tail)).toEqual(["new"]);

    fs.renameSync(log, `${log}.old`);
    expect(await readAll(tail)).toBeUndefined();
    fs.writeFileSync(log, "a much longer file than before\n");
    expect(await readAll(tail)).toEqual(["a much longer file than before"]);
  });

  describe("ClientLogWatcher", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: new Date(2026, 11, 15, 11, 0) });
    });
    afterEach(() => vi.useRealTimers());

    /** File reads are real, only the pause between them is skipped. */
    const nextChange = (onChange: ReturnType<typeof vi.fn>) =>
      vi.waitFor(
        async () => {
          await vi.advanceTimersByTimeAsync(1000);
          expect(onChange).toHaveBeenCalled();
        },
        { timeout: 5000, interval: 5 },
      );

    it("reports the known characters first and every change after that", async () => {
      fs.writeFileSync(log, `${levelUp("Aria", 17)}\n${area("G1_15", 15)}\n${scene("Ogham Manor")}\n`);
      const onChange = vi.fn();
      const watcher = new ClientLogWatcher(() => log, onChange);

      expect(await watcher.watch()).toEqual({
        path: log,
        isCustomPath: false,
        isFound: true,
        characters: [{ name: "Aria", className: "Witch", level: 17, isPartyMember: false }],
        area: { id: "G1_15", level: 15, name: "Ogham Manor" },
        passiveEvents: [],
        questPoints: {},
      });

      onChange.mockClear();
      fs.appendFileSync(log, `${levelUp("Aria", 18)}\n`);
      await nextChange(onChange);
      watcher.stop();
      expect(onChange.mock.calls[0][0].characters[0].level).toBe(18);
    });

    it("hands on the passives allocated after the start, not those before", async () => {
      fs.writeFileSync(log, `${levelUp("Aria", 17)}\n${passive("spells18", "Spell Damage")}\n${questPoints()}\n`);
      const onChange = vi.fn();
      const watcher = new ClientLogWatcher(() => log, onChange);
      const initial = await watcher.watch();

      expect([initial.passiveEvents, initial.questPoints]).toEqual([[], { Aria: { passive: 2, weaponSet: 0 } }]);

      onChange.mockClear();
      fs.appendFileSync(log, `${passive("spells15", "Spell Damage")}\n`);
      await nextChange(onChange);
      watcher.stop();
      const [event] = onChange.mock.calls[0][0].passiveEvents;
      expect(event).toMatchObject({ allocated: true, id: "spells15", character: "Aria" });
      // Counted from the start of the reading, so a later start never repeats a number.
      expect(event.seq).toBeGreaterThanOrEqual(new Date(2026, 11, 15, 11, 0).getTime() * 1000);
    });

    it("does not show the zone of a past session", async () => {
      vi.setSystemTime(new Date(2026, 11, 15, 18, 0));
      fs.writeFileSync(log, `${area("G1_15", 15)}\n${scene("Ogham Manor")}\n`);
      const watcher = new ClientLogWatcher(() => log, vi.fn());

      expect((await watcher.watch()).area).toBeUndefined();
      watcher.stop();
    });

    it("waits for a missing log, and a chosen file wins over the found one", async () => {
      const chosen = path.join(dir, "chosen.txt");
      const onChange = vi.fn();
      const watcher = new ClientLogWatcher(() => log, onChange);

      const missing = {
        path: chosen,
        isCustomPath: true,
        isFound: false,
        characters: [],
        passiveEvents: [],
        questPoints: {},
      };
      expect(await watcher.watch(chosen)).toEqual(missing);
      // The other windows still show the file before, so they hear of the change too.
      expect(onChange).toHaveBeenCalledExactlyOnceWith(missing);

      onChange.mockClear();
      fs.writeFileSync(chosen, `${levelUp("Cleo", 3)}\n`);
      await nextChange(onChange);
      watcher.stop();
      expect(onChange.mock.calls[0][0]).toMatchObject({ isFound: true, characters: [{ name: "Cleo", level: 3 }] });
    });

    it("looks for a log found automatically again once it is gone", async () => {
      const moved = path.join(dir, "moved.txt");
      let found = log;
      fs.writeFileSync(log, `${levelUp("Aria", 17)}\n`);
      const onChange = vi.fn();
      const watcher = new ClientLogWatcher(() => found, onChange);

      expect(await watcher.watch()).toMatchObject({ path: log, isFound: true });

      fs.rmSync(log);
      found = moved;
      fs.writeFileSync(moved, `${levelUp("Aria", 18)}\n`);
      onChange.mockClear();
      await vi.waitFor(
        async () => {
          await vi.advanceTimersByTimeAsync(1000);
          expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ path: moved, isFound: true }));
        },
        { timeout: 10000, interval: 5 },
      );
      watcher.stop();
      expect(onChange.mock.lastCall![0].characters[0].level).toBe(18);
    });
  });
});

it("looks in every Steam library", () => {
  const vdf = '"libraryfolders"\n{\n"0"\n{\n"path"\t\t"C:\\\\Steam"\n}\n"1"\n{\n"path"\t\t"D:\\\\SteamLibrary"\n"apps" { "1" "2" }\n}\n}';
  expect(parseSteamLibraries(vdf)).toEqual(["C:\\Steam", "D:\\SteamLibrary"]);

  const steam = path.join("X", "Steam");
  const logIn = (library: string) =>
    path.join(library, "steamapps", "common", "Path of Exile 2", "logs", "Client.txt");
  expect(clientLogCandidates([steam], ["P"], () => '"path" "Y"')).toEqual([
    logIn(steam),
    logIn("Y"),
    path.join("P", "Grinding Gear Games", "Path of Exile 2", "logs", "Client.txt"),
  ]);
  expect(clientLogCandidates([steam], [], () => undefined)).toEqual([logIn(steam)]);
});
