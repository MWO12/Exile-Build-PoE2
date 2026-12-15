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
