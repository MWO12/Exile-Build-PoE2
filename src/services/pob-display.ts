const POB_COLOR_CODE_PATTERN = /\^(?:x[0-9a-fA-F]{6}|[0-9])/g;
const POB_META_TAG_PATTERN = /\{[^}]+\}/g;
/** Characters kept of a text from PoB, about 40 pages. Stored builds share a few MB of localStorage. */
export const MAX_NOTES_LENGTH = 100_000;

function normalizeLineBreaks(value: string) {
  return value.replace(/\r\n?/g, "\n");
}

/** Without a "}" behind it every "{" would search to the end of the line, so the rest is left out. */
export function stripMetaTags(line: string) {
  const end = line.lastIndexOf("}") + 1;
  return line.slice(0, end).replace(POB_META_TAG_PATTERN, "") + line.slice(end);
}

/** A regex like `/[ \t]+$/` takes quadratic time on a long run of spaces. */
function trimLineEnd(line: string) {
  let end = line.length;
  while (end > 0 && (line[end - 1] === " " || line[end - 1] === "\t")) end -= 1;
  return line.slice(0, end);
}

export function sanitizePobNotes(value: string) {
  return normalizeLineBreaks(value)
    .replace(POB_COLOR_CODE_PATTERN, "")
    .split("\n")
    .map(trimLineEnd)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_NOTES_LENGTH)
    .trimEnd();
}

export function sanitizePobInlineText(value: string) {
  return sanitizePobNotes(value).replace(/\s+/g, " ").trim();
}

/** "Witch · Lich", or just "Monk" before the first ascendancy. */
export function formatBuildClass(build: { className: string; ascendancy: string }) {
  return [build.className, build.ascendancy].filter(Boolean).join(" · ");
}

export function splitPobParagraphs(value: string) {
  return sanitizePobNotes(value)
    .split(/\n{2,}/)
    .map((section) =>
      section
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .join("\n"),
    )
    .filter(Boolean);
}

export interface ParsedPobItemDisplay {
  propertyLines: string[];
  modifierLines: string[];
}

export interface PobItemMod {
  text: string;
  source:
    | "prefix"
    | "suffix"
    | "implicit"
    | "enchant"
    | "rune"
    | "desecrated"
    | "fractured"
    | "crafted"
    | "corrupted"
    | "unknown";
  tier?: number;
}

export interface ParsedPobItemDetailed {
  propertyLines: string[];
  mods: PobItemMod[];
}

/** A single socket color. */
export type SocketColor = "R" | "G" | "B" | "W" | "A" | "DV";

/** A group of linked sockets. */
export interface SocketGroup {
  colors: SocketColor[];
}

/**
 * Parse the "Sockets: R-G-B W R-G" line from PoB rawText.
 * Returns array of socket groups (each group = linked sockets).
 * Returns null if no sockets line found.
 */
export function parseItemSockets(rawText: string): SocketGroup[] | null {
  const match = rawText.match(/^Sockets:\s*(.+)$/im);
  if (!match) return null;

  const groups = match[1].trim().split(/\s+/);
  const result: SocketGroup[] = [];

  for (const group of groups) {
    const colors = group.split("-").map((c) => {
      const upper = c.trim().toUpperCase();
      if (upper === "R" || upper === "G" || upper === "B" || upper === "W" || upper === "A" || upper === "DV") {
        return upper as SocketColor;
      }
      return "W" as SocketColor; // fallback
    });
    if (colors.length > 0) result.push({ colors });
  }

  return result.length > 0 ? result : null;
}

/** Lines that are purely internal PoB metadata and should never be displayed. */
export function isMetaLine(line: string) {
  return (
    /^Rarity:/i.test(line) ||
    /^Unique ID:/i.test(line) ||
    /^[0-9a-f]{12,}$/i.test(line) ||
    /BasePercentile/i.test(line) ||
    /^Implicits:\s*\d+/i.test(line) ||
    /^crafted:\s*true$/i.test(line) ||
    /^Prefix:\s*/i.test(line) ||
    /^Suffix:\s*/i.test(line) ||
    /^(Selected |Has )?(Alt |Base )?Variant( \w+)?:/i.test(line) ||
    /^Allow Duplicate Variants:/i.test(line) ||
    /^League:/i.test(line) ||
    /^Rune:/i.test(line) ||
    /^Item Level:/i.test(line) ||
    /^Quality:\s*\d+/i.test(line) ||
    /^Sockets:/i.test(line) ||
    /^LevelReq:/i.test(line) ||
    /^Catalyst/i.test(line) ||
    /^(Searing Exarch|Eater of Worlds|Shaper|Elder|Crusader|Hunter|Redeemer|Warlord) Item$/i.test(line) ||
    line === "--------"
  );
}

export function parsePobItemDisplay(rawText: string): ParsedPobItemDisplay {
  const detailed = parsePobItemDetailed(rawText);

  return {
    propertyLines: detailed.propertyLines,
    modifierLines: detailed.mods.map((m) => m.text),
  };
}

export function parsePobItemDetailed(rawText: string): ParsedPobItemDetailed {
  const rawLines = normalizeLineBreaks(rawText)
    .split("\n")
    .map((l) => l.trim());

  // --- Step 1: extract implicit count and selected variants ---
  let implicitCount = 0;
  let implicitsLineIndex = -1;
  // PoB2 uniques can have up to six variants active at once ("Selected Alt Variant Two: 5").
  const selectedVariants = new Set<number>();

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];

    const implMatch = line.match(/^Implicits:\s*(\d+)/i);
    if (implMatch) {
      implicitCount = Number(implMatch[1]);
      implicitsLineIndex = i;
    }

    const variantMatch = line.match(/^Selected (?:Alt )?Variant(?: \w+)?:\s*(\d+)/i);
    if (variantMatch) {
      selectedVariants.add(Number(variantMatch[1]));
    }
  }

  // --- Step 2: split into "before Implicits" (properties) and "after Implicits" (mods) ---
  // Everything after "Implicits: N" in the raw text is mod text lines.
  // If no Implicits line found, try to detect mods heuristically.

  const beforeImplicits: string[] = [];
  const afterImplicits: string[] = [];

  if (implicitsLineIndex >= 0) {
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      if (i <= implicitsLineIndex) {
        beforeImplicits.push(line);
      } else {
        afterImplicits.push(line);
      }
    }
  } else {
    // No Implicits line — all lines go to "before" (legacy/simple items)
    beforeImplicits.push(...rawLines);
  }

  // --- Step 3: clean property lines (before Implicits, minus header and meta) ---
  const cleanedProperties: string[] = [];
  let headerSkipped = 0;

  for (const raw of beforeImplicits) {
    const clean = stripMetaTags(raw).replace(POB_COLOR_CODE_PATTERN, "").trim();
    if (!clean) continue;
    if (isMetaLine(clean)) continue;

    // Skip first 1-2 header lines (item name, base type) — lines without ":"
    if (headerSkipped < 2 && !clean.includes(":")) {
      headerSkipped++;
      continue;
    }

    cleanedProperties.push(clean);
  }

  // --- Step 4: turn the lines after "Implicits: N" into mods ---
  // The first N lines are implicits, enchants and rune mods. Tags must be read, and
  // unselected variants dropped, before the tags are stripped. The "Prefix:"/"Suffix:"
  // declarations are not used: empty affixes are declared too and one affix can give
  // several lines, so declarations and lines do not match up one to one.
  const mods: PobItemMod[] = afterImplicits.flatMap((rawLine, index): PobItemMod[] => {
    const variantTag = rawLine.match(/\{variant:([^}]+)\}/i);
    const allowed = variantTag?.[1].split(",").map((v) => Number(v.trim()));

    if (allowed && selectedVariants.size > 0 && !allowed.some((v) => selectedVariants.has(v))) {
      return [];
    }

    const text = stripMetaTags(rawLine).replace(POB_COLOR_CODE_PATTERN, "").trim();

    if (!text || isMetaLine(text)) {
      return [];
    }

    if (/^(?:Twice )?Corrupted$/i.test(text)) {
      return [{ text, source: "corrupted" }];
    }

    const tagged = (["rune", "enchant", "desecrated", "fractured", "crafted"] as const).find((tag) =>
      rawLine.includes(`{${tag}}`),
    );

    return [{ text, source: tagged ?? (index < implicitCount ? "implicit" : "unknown") }];
  });

  return { propertyLines: cleanedProperties, mods };
}
