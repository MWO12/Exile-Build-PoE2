/**
 * Turns what the user pasted (share link, export code or XML) into Path of Building
 * XML. Kept free of Electron windows so it can be tested.
 */

import { gunzipSync, inflateRawSync, inflateSync } from "node:zlib";
import { t } from "./i18n";

/** Far above any real build (the largest seen is 200 KB); stops decompression bombs. */
const MAX_XML_BYTES = 50 * 1024 * 1024;

export function isPobXml(value: string) {
  return /<PathOfBuilding2?[\s>]/i.test(value) || /<Build[\s>]/i.test(value);
}

export function assertPobXml(value: string) {
  const normalized = value.trim();

  if (!isPobXml(normalized)) {
    throw new Error(t("electron.invalidPobContent"));
  }

  return normalized;
}

export function decodePobCodeToXml(code: string) {
  const cleaned = code.replace(/\s+/g, "").trim();

  if (!cleaned) {
    throw new Error(t("electron.emptyPobCode"));
  }

  const normalizedBase64 = cleaned.replace(/-/g, "+").replace(/_/g, "/");
  const paddedBase64 = normalizedBase64.padEnd(
    normalizedBase64.length + ((4 - (normalizedBase64.length % 4)) % 4),
    "=",
  );
  const compressed = Buffer.from(paddedBase64, "base64");

  if (compressed.length === 0) {
    throw new Error(t("electron.decodeFailed"));
  }

  const attempts = [inflateRawSync, inflateSync, gunzipSync];

  for (const inflate of attempts) {
    try {
      const xml = inflate(compressed, { maxOutputLength: MAX_XML_BYTES }).toString("utf8");

      if (isPobXml(xml)) {
        return xml;
      }
    } catch {
      continue;
    }
  }

  throw new Error(t("electron.decompressFailed"));
}

/**
 * Public PoB hosting sites and the address of the raw export code, as listed in
 * PoB2's own `Modules/BuildSiteTools.lua`. Maxroll is in that list too and is left
 * out on purpose: this project does not call Maxroll endpoints.
 */
const POB_HOSTS: Array<{ hosts: string[]; path: RegExp; raw: (id: string) => string }> = [
  { hosts: ["pobb.in"], path: /^\/(?:pob\/)?([\w-]+)(?:\/raw)?$/, raw: (id) => `https://pobb.in/${id}/raw` },
  {
    hosts: ["poe.ninja", "poe2.ninja"],
    path: /^\/(?:poe2\/)?pob\/(?:raw\/)?([\w-]+)$/,
    raw: (id) => `https://poe.ninja/poe2/pob/raw/${id}`,
  },
  { hosts: ["pob.codes"], path: /^\/b\/([\w-]+)$/, raw: (id) => `https://api.pob.codes/${id}/raw` },
  { hosts: ["poe2db.tw"], path: /^\/(?:\w+\/)?pob\/([\w-]+)(?:\/raw)?$/, raw: (id) => `https://poe2db.tw/pob/${id}/raw` },
  { hosts: ["pastebin.com"], path: /^\/(?:raw\/)?(\w+)$/, raw: (id) => `https://pastebin.com/raw/${id}` },
  { hosts: ["rentry.co"], path: /^\/(?:paste\/)?([\w-]+)(?:\/raw)?$/, raw: (id) => `https://rentry.co/paste/${id}/raw` },
];

/**
 * Every host a link import may contact, directly or after a redirect: the sharing
 * sites above plus the raw-code hosts they map to (e.g. api.pob.codes).
 */
export const POB_DOWNLOAD_HOSTS: ReadonlySet<string> = new Set([
  ...POB_HOSTS.flatMap((entry) => entry.hosts),
  ...POB_HOSTS.map((entry) => new URL(entry.raw("x")).hostname),
]);

export function isAllowedPobDownloadHost(hostname: string) {
  return POB_DOWNLOAD_HOSTS.has(hostname.toLowerCase().replace(/^www\./, ""));
}

export function normalizePobLink(rawLink: string) {
  const trimmed = rawLink.trim();
  const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  const hostname = url.hostname.toLowerCase().replace(/^www\./, "");

  if (url.protocol !== "https:") {
    throw new Error(t("electron.unsupportedScheme"));
  }

  if (hostname === "maxroll.gg" || hostname.endsWith(".maxroll.gg")) {
    throw new Error(t("electron.maxrollLink"));
  }

  const site = POB_HOSTS.find((entry) => entry.hosts.includes(hostname));

  if (!site) {
    throw new Error(t("electron.unsupportedHost", { host: hostname }));
  }

  const id = url.pathname.replace(/\/+$/, "").match(site.path)?.[1];

  if (!id) {
    // e.g. a poe.ninja character page, which is not a PoB link
    throw new Error(t(hostname === "pastebin.com" ? "electron.invalidPastebinLink" : "electron.notAPobLink"));
  }

  return site.raw(id);
}
