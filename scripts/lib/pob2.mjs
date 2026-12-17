/**
 * Shared helpers for the PoE2 data scripts (fetch-pob2-*.mjs, convert-pob2-tree.mjs).
 *
 * Source: Path of Building Community, PoE2 fork. Every script reads from the same
 * pinned commit so that generated data is reproducible. To update the data, bump
 * POB2_COMMIT, re-run `npm run data:poe2` and review the diff.
 *
 * Offline / test use: set POB2_LOCAL_DIR to a directory that mirrors the repo's
 * `src/` folder (e.g. `<dir>/Data/Skills/act_str.lua`); nothing is fetched then.
 *
 * Game data (c) Grinding Gear Games.
 */

import { readFileSync } from "fs";
import { resolve } from "path";
import luaparse from "luaparse";

/** PathOfBuildingCommunity/PathOfBuilding-PoE2, master as of 2026-12-14. */
export const POB2_COMMIT = "3d6df1a";
export const POB2_REPO = "PathOfBuildingCommunity/PathOfBuilding-PoE2";
const RAW_BASE = `https://raw.githubusercontent.com/${POB2_REPO}/${POB2_COMMIT}/src`;

export const POB2_SOURCE = { repo: POB2_REPO, commit: POB2_COMMIT };

/** Reads `src/<path>` of the pinned PoB2 commit (or from POB2_LOCAL_DIR). */
export async function fetchPob2(path) {
  const local = process.env.POB2_LOCAL_DIR;
  if (local) return readFileSync(resolve(local, path), "utf8");

  const response = await fetch(`${RAW_BASE}/${path}`);
  if (!response.ok) throw new Error(`Fetch failed for ${path}: ${response.status}`);
  return response.text();
}

/** Lua source -> AST. Locations are off: the tree file is ~2.8 MB. */
export function parseLua(source) {
  return luaparse.parse(source, {
    comments: false,
    locations: false,
    ranges: false,
    luaVersion: "5.3",
  });
}

/** Marker for `SkillType.Foo` style references so callers can tell them from strings. */
export class LuaRef {
  constructor(name) {
    this.name = name;
  }
}

/**
 * Evaluates the data subset of Lua these files use: table constructors, strings,
 * numbers, booleans, nil, negation and dotted references. Anything else (function
 * calls such as `mod(...)`, arithmetic, ...) evaluates to `undefined` and is
 * dropped. Nothing is ever executed.
 *
 * A table whose keys are all consecutive integers 1..n becomes an array,
 * anything else becomes a plain object (numeric keys become strings).
 * CAUTION: Lua's [1] is JS index 0. A table that is looked up by id (like the tree's
 * `groups`) must be re-keyed by the caller as `index + 1` if it arrives as an array.
 */
export function evalLua(node) {
  switch (node.type) {
    case "StringLiteral":
      return node.value ?? unquote(node.raw);
    case "NumericLiteral":
      return node.value;
    case "BooleanLiteral":
      return node.value;
    case "NilLiteral":
      return undefined;
    case "UnaryExpression":
      if (node.operator === "-") {
        const value = evalLua(node.argument);
        return typeof value === "number" ? -value : undefined;
      }
      return undefined;
    case "MemberExpression": {
      const base = refName(node.base);
      return base ? new LuaRef(`${base}.${node.identifier.name}`) : undefined;
    }
    case "TableConstructorExpression":
      return evalTable(node);
    default:
      return undefined;
  }
}

function refName(node) {
  if (node.type === "Identifier") return node.name;
  if (node.type === "MemberExpression") {
    const base = refName(node.base);
    return base ? `${base}.${node.identifier.name}` : null;
  }
  return null;
}

/**
 * luaparse leaves `StringLiteral.value` null here, so the raw token is decoded by
 * hand. Handles the escapes Lua 5.3 knows: \a \b \f \n \r \t \v \\ \" \' \<newline>,
 * \z, \ddd, \xXX and \u{XXX}. Long brackets ([[...]]) are not used by the data.
 */
const SIMPLE_ESCAPES = { a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "\\": "\\", '"': '"', "'": "'", "\n": "\n" };

export function unquote(raw) {
  if (raw[0] === "[") return raw.replace(/^\[=*\[\n?/, "").replace(/\]=*\]$/, "");
  const body = raw.slice(1, -1);
  if (!body.includes("\\")) return body;

  return body.replace(/\\(z\s*|x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\}|\d{1,3}|[\s\S])/g, (match, code) => {
    if (code in SIMPLE_ESCAPES) return SIMPLE_ESCAPES[code];
    if (code[0] === "z") return "";
    if (code[0] === "x") return String.fromCharCode(parseInt(code.slice(1), 16));
    if (code[0] === "u") return String.fromCodePoint(parseInt(code.slice(2, -1), 16));
    if (/^\d/.test(code)) return String.fromCharCode(Number(code));
    throw new Error(`Invalid Lua escape ${match}`);
  });
}

function evalTable(node) {
  const positional = [];
  const keyed = {};
  let hasKeyed = false;

  for (const field of node.fields) {
    if (field.type === "TableValue") {
      positional.push(evalLua(field.value));
      continue;
    }

    const key =
      field.type === "TableKeyString" ? field.key.name : keyName(evalLua(field.key));
    if (key === undefined) continue;
    keyed[key] = evalLua(field.value);
    hasKeyed = true;
  }

  if (!hasKeyed) return positional;

  const keys = Object.keys(keyed);
  const isArray =
    positional.length === 0 &&
    keys.every((key, i) => /^\d+$/.test(key)) &&
    keys.map(Number).sort((a, b) => a - b).every((n, i) => n === i + 1);

  if (isArray) return keys.map(Number).sort((a, b) => a - b).map((n) => keyed[String(n)]);

  positional.forEach((value, i) => {
    keyed[String(i + 1)] = value;
  });
  return keyed;
}

function keyName(value) {
  if (value instanceof LuaRef) return value.name;
  if (typeof value === "string" || typeof value === "number") return String(value);
  return undefined;
}

/**
 * Walks a parsed file and collects every `<table>["<id>"] = { ... }` assignment
 * (`skills["X"] = {...}`, `itemBases["Metadata/..."] = {...}`), evaluated.
 * Returns `[id, value][]` in file order.
 */
export function collectAssignments(ast, tableName) {
  const out = [];

  const visit = (node) => {
    if (!node || typeof node !== "object") return;

    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }

    if (node.type === "AssignmentStatement") {
      node.variables.forEach((variable, i) => {
        if (
          variable.type === "IndexExpression" &&
          variable.base.type === "Identifier" &&
          variable.base.name === tableName &&
          variable.index.type === "StringLiteral"
        ) {
          const id = variable.index.value ?? unquote(variable.index.raw);
          const init = node.init[i];
          if (init) out.push([id, evalLua(init)]);
        }
      });
      return;
    }

    // The files are `return function(skills, ...) <assignments> end`: descend into the
    // return value and function bodies only, never into expression subtrees.
    if (node.type === "ReturnStatement") visit(node.arguments);
    else if (node.body) visit(node.body);
  };

  visit(ast);
  return out;
}

/** The table a data file `return`s (tree.lua). */
export function evalReturnedTable(ast) {
  const statement = ast.body.find((node) => node.type === "ReturnStatement");
  if (!statement) throw new Error("No return statement found");
  return evalLua(statement.arguments[0]);
}

/**
 * Same rule as the PoE1 scripts: this data comes off the network and ships inside
 * the app, so no free text reaches the output without being checked against the
 * shape real game data has.
 */
export const SAFE_NAME = /^[A-Za-zÀ-ÖØ-öø-ÿ0-9 '(),.:/+-]{1,80}$/;
export const SAFE_IDENT = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
export const SAFE_PATH = /^[A-Za-z0-9_/.-]{1,200}$/;

export const safeName = (value) => (typeof value === "string" && SAFE_NAME.test(value) ? value : null);
export const safeIdent = (value) => (typeof value === "string" && SAFE_IDENT.test(value) ? value : null);

/** `{ [SkillType.A] = true, ... }` (evaluated to an object) -> ["A", ...] */
export function skillTypeNames(table) {
  if (!table || typeof table !== "object") return [];
  const keys = Array.isArray(table) ? table.map((ref) => ref?.name).filter(Boolean) : Object.keys(table);
  return keys.map((key) => key.replace(/^SkillType\./, ""));
}
