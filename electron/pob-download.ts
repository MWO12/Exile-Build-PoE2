/**
 * Downloads a Path of Building share link with hard limits: https only, only the
 * build-sharing hosts the resolver knows (checked on every redirect hop), one
 * deadline for the whole download including the body, and a cap on the body size.
 * Kept free of Electron windows so it can be tested with a fake `fetch`.
 */

import { isAllowedPobDownloadHost } from "./pob-source";
import { t } from "./i18n";

/** One deadline for request, redirects and body together. */
export const DOWNLOAD_TIMEOUT_MS = 30_000;
/** Real builds are far below 1 MB as code; this is generous but stops runaway bodies. */
export const MAX_DOWNLOAD_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;

type FetchLike = (url: string, init: { redirect: "manual"; signal: AbortSignal }) => Promise<Response>;

export interface DownloadOptions {
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  maxBytes?: number;
}

/** An error whose message is already user-facing and must not be remapped. */
class PobDownloadError extends Error {}

function assertAllowedUrl(raw: string, redirected: boolean) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new PobDownloadError(t("electron.unsupportedHost", { host: raw.slice(0, 80) }));
  }

  if (url.protocol !== "https:") {
    throw new PobDownloadError(t("electron.unsupportedScheme"));
  }

  if (!isAllowedPobDownloadHost(url.hostname)) {
    throw new PobDownloadError(
      t(redirected ? "electron.redirectBlocked" : "electron.unsupportedHost", { host: url.hostname }),
    );
  }

  return url;
}

function abortReason(signal: AbortSignal) {
  return Object.assign(new Error("aborted"), { name: "AbortError", signal });
}

async function readCappedText(response: Response, maxBytes: number, signal: AbortSignal) {
  const tooLarge = () =>
    new PobDownloadError(t("electron.downloadTooLarge", { limit: Math.round(maxBytes / (1024 * 1024)) }));

  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => {});
    throw tooLarge();
  }

  if (!response.body) {
    return "";
  }

  const reader = response.body.getReader();
  const aborted = new Promise<never>((_, reject) => {
    if (signal.aborted) {
      reject(abortReason(signal));
    }
    signal.addEventListener("abort", () => reject(abortReason(signal)), { once: true });
  });
  aborted.catch(() => {});

  const chunks: Uint8Array[] = [];
  let received = 0;

  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), aborted]);
      if (done) {
        break;
      }
      received += value.byteLength;
      if (received > maxBytes) {
        throw tooLarge();
      }
      chunks.push(value);
    }
  } catch (err) {
    await reader.cancel().catch(() => {});
    throw err;
  }

  return Buffer.concat(chunks).toString("utf8");
}

export async function downloadPobText(startUrl: string, options: DownloadOptions = {}) {
  const fetchImpl: FetchLike = options.fetchImpl ?? ((url, init) => fetch(url, init));
  const maxBytes = options.maxBytes ?? MAX_DOWNLOAD_BYTES;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? DOWNLOAD_TIMEOUT_MS);

  try {
    let current = assertAllowedUrl(startUrl, false);

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const response = await fetchImpl(current.toString(), { redirect: "manual", signal: controller.signal });
      const location = response.headers.get("location");

      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel().catch(() => {});
        let next: string;
        try {
          next = new URL(location, current).toString();
        } catch {
          throw new PobDownloadError(t("electron.networkError"));
        }
        current = assertAllowedUrl(next, true);
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new PobDownloadError(t("electron.downloadFailed", { status: response.status }));
      }

      return (await readCappedText(response, maxBytes, controller.signal)).trim();
    }

    throw new PobDownloadError(t("electron.tooManyRedirects"));
  } catch (err: unknown) {
    if (err instanceof PobDownloadError) {
      throw new Error(err.message);
    }
    if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
      throw new Error(t("electron.networkTimeout"));
    }
    throw new Error(t("electron.networkError"));
  } finally {
    clearTimeout(timer);
  }
}
