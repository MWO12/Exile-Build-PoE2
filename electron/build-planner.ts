/**
 * Puts `.build` files into the folder the game's Build Planner watches. Kept free of Electron
 * windows so it can be tested. The folder also holds files from other tools, so nothing is
 * replaced unless the user said so.
 */

import fs from "node:fs";
import path from "node:path";

export interface PlannerFile {
  /** Name without extension, as the build calls itself. */
  name: string;
  content: string;
}

export type ConflictChoice = "replace" | "keep-both" | "cancel";

/** Far above any real build (the largest seen is 70 KB). */
const MAX_FILES = 100;
const MAX_CONTENT_LENGTH = 5 * 1024 * 1024;
const EXTENSION = ".build";

export function buildPlannerDir(documentsDir: string) {
  return path.join(documentsDir, "My Games", "Path of Exile 2", "BuildPlanner");
}

/** Build names come from strangers: no separators, no reserved names, no endless paths. */
export function toFileStem(name: string) {
  const stem = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .slice(0, 120)
    .replace(/^[\s.]+|[\s.]+$/g, "");

  return /^(?:con|prn|aux|nul|com\d|lpt\d)?(?:\..*)?$/i.test(stem) ? `Build ${stem}`.trim() : stem;
}

/** Checks what the renderer sent before anything touches the disk. */
export function parsePlannerFiles(value: unknown): PlannerFile[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_FILES) {
    throw new Error("Invalid build planner export");
  }

  return value.map((file: Partial<PlannerFile> | null) => {
    if (
      typeof file?.name !== "string" ||
      typeof file.content !== "string" ||
      file.content.length > MAX_CONTENT_LENGTH ||
      typeof JSON.parse(file.content)?.name !== "string"
    ) {
      throw new Error("Invalid build planner export");
    }

    return { name: file.name, content: file.content };
  });
}

function freeName(stem: string, isTaken: (fileName: string) => boolean) {
  let fileName = stem + EXTENSION;

  for (let copy = 2; isTaken(fileName); copy += 1) {
    fileName = `${stem} (${copy})${EXTENSION}`;
  }

  return fileName;
}

/** The game reads the folder while we write, so a file only gets its name once it is complete. */
export function writeFileWhole(filePath: string, content: string) {
  const temporary = `${filePath}.${process.pid}.tmp`;

  try {
    fs.writeFileSync(temporary, content, "utf8");
    fs.renameSync(temporary, filePath);
  } catch (error) {
    fs.rmSync(temporary, { force: true });
    throw error;
  }
}

/**
 * Returns the names of the files, or null when the user cancelled; then nothing was written.
 * `askConflict` is called at most once, with every name that exists with other content.
 */
export async function writePlannerFiles(
  dir: string,
  files: PlannerFile[],
  askConflict: (fileNames: string[]) => Promise<ConflictChoice>,
): Promise<string[] | null> {
  const planned = new Set<string>();
  // Two loadouts can have the same title. Windows ignores case in file names.
  const targets = files.map((file) => {
    const fileName = freeName(toFileStem(file.name), (name) => planned.has(name.toLowerCase()));
    planned.add(fileName.toLowerCase());
    return { fileName, content: file.content };
  });
  const exists = (fileName: string) => fs.existsSync(path.join(dir, fileName));
  const isSame = ({ fileName, content }: (typeof targets)[number]) =>
    fs.readFileSync(path.join(dir, fileName), "utf8") === content;

  fs.mkdirSync(dir, { recursive: true });

  const conflicts = targets.filter((target) => exists(target.fileName) && !isSame(target));
  const choice = conflicts.length > 0 ? await askConflict(conflicts.map((target) => target.fileName)) : "replace";

  if (choice === "cancel") return null;

  return targets.map((target) => {
    let { fileName } = target;

    if (choice === "keep-both" && conflicts.includes(target)) {
      fileName = freeName(
        fileName.slice(0, -EXTENSION.length),
        (name) => exists(name) || planned.has(name.toLowerCase()),
      );
      planned.add(fileName.toLowerCase());
    }

    writeFileWhole(path.join(dir, fileName), target.content);
    return fileName;
  });
}

// ── "Next" file (P8) ──

/** Mirrors `NEXT_FILE_AUTHOR` and `NEXT_FILE_SUFFIX` in `src/services/build-planner-export.ts`. */
export const NEXT_FILE_AUTHOR = "Exile Build PoE2 (Next)";
export const NEXT_FILE_SUFFIX = " - Next";

/** Leaves room for the suffix within the length `toFileStem` allows. */
const MAX_NEXT_STEM = 120 - NEXT_FILE_SUFFIX.length;

/** `foreign`: a file of that name exists and is not ours; it was left alone. */
export interface NextFileResult {
  fileName: string;
  status: "written" | "unchanged" | "foreign";
}

export interface RemoveNextResult {
  fileName: string;
  status: "removed" | "missing" | "foreign";
}

function isNextBuild(value: unknown): value is { name: string; author: string } {
  const build = value as { name?: unknown; author?: unknown } | null;
  return (
    typeof build?.name === "string" &&
    build.name.endsWith(NEXT_FILE_SUFFIX) &&
    build.author === NEXT_FILE_AUTHOR
  );
}

/** True only for a "Next" file this app wrote: both markers, valid JSON. */
export function isOwnNextFile(content: string) {
  try {
    return isNextBuild(JSON.parse(content));
  } catch {
    return false;
  }
}

/** `<stem> - Next.build`, with the suffix kept however long the build's name is. */
export function nextFileName(name: string) {
  const base = name.endsWith(NEXT_FILE_SUFFIX) ? name.slice(0, -NEXT_FILE_SUFFIX.length) : name;
  const stem = toFileStem(base).slice(0, MAX_NEXT_STEM).replace(/[\s.]+$/, "") || "Build";
  return `${stem}${NEXT_FILE_SUFFIX}${EXTENSION}`;
}

/** Checks what the renderer sent: only a marked "Next" build is written this way. */
export function parseNextFile(value: unknown) {
  if (typeof value !== "string" || value.length > MAX_CONTENT_LENGTH) throw new Error("Invalid next file");

  let build: unknown;
  try {
    build = JSON.parse(value);
  } catch {
    throw new Error("Invalid next file");
  }
  if (!isNextBuild(build)) throw new Error("Invalid next file");

  return { name: build.name, content: value };
}

function readIfExists(filePath: string) {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

/**
 * Writes the "Next" file without asking, but only over a file of our own. Written whole under a
 * temporary name and then renamed, so the game, which reloads the folder when a file is added,
 * renamed or deleted, never reads half a file. Unchanged content is not written again.
 */
export function writeNextFile(dir: string, file: { name: string; content: string }): NextFileResult {
  const fileName = nextFileName(file.name);
  const filePath = path.join(dir, fileName);

  fs.mkdirSync(dir, { recursive: true });

  const existing = readIfExists(filePath);

  if (existing !== undefined && !isOwnNextFile(existing)) return { fileName, status: "foreign" };
  if (existing === file.content) return { fileName, status: "unchanged" };

  writeFileWhole(filePath, file.content);
  return { fileName, status: "written" };
}

/** Deletes the "Next" file of a build, never someone else's file. The UI asks first. */
export function removeNextFile(dir: string, name: string): RemoveNextResult {
  const fileName = nextFileName(name);
  const filePath = path.join(dir, fileName);
  const existing = readIfExists(filePath);

  if (existing === undefined) return { fileName, status: "missing" };
  if (!isOwnNextFile(existing)) return { fileName, status: "foreign" };

  fs.rmSync(filePath);
  return { fileName, status: "removed" };
}
