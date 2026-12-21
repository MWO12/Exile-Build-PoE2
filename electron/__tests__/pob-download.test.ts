import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  app: { getPath: () => "/tmp/exile-build-poe-test" },
}));

import { downloadPobText } from "../pob-download";

const OK_URL = "https://pobb.in/abc123/raw";

function textResponse(body: string, init: ResponseInit = {}) {
  return new Response(body, { status: 200, ...init });
}

function redirect(location: string) {
  return new Response(null, { status: 302, headers: { location } });
}

describe("downloadPobText", () => {
  it("downloads a normal link from an allowed host", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(textResponse("  <PathOfBuilding2></PathOfBuilding2>\n"));

    await expect(downloadPobText(OK_URL, { fetchImpl })).resolves.toBe("<PathOfBuilding2></PathOfBuilding2>");
    expect(fetchImpl.mock.calls[0][1].redirect).toBe("manual");
  });

  it("follows a redirect between allowed hosts", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(redirect("https://api.pob.codes/x/raw"))
      .mockResolvedValueOnce(textResponse("code"));

    await expect(downloadPobText(OK_URL, { fetchImpl })).resolves.toBe("code");
    expect(fetchImpl.mock.calls[1][0]).toBe("https://api.pob.codes/x/raw");
  });

  it("rejects a wrong scheme without fetching", async () => {
    const fetchImpl = vi.fn();

    await expect(downloadPobText("http://pobb.in/abc/raw", { fetchImpl })).rejects.toThrow(/https/);
    await expect(downloadPobText("file:///C:/secret.txt", { fetchImpl })).rejects.toThrow(/https/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects an unknown host without fetching", async () => {
    const fetchImpl = vi.fn();

    await expect(downloadPobText("https://example.com/build", { fetchImpl })).rejects.toThrow(/example\.com/);
    await expect(downloadPobText("https://127.0.0.1/build", { fetchImpl })).rejects.toThrow(/not supported/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("stops a redirect to an unknown host or to http", async () => {
    const toUnknown = vi.fn().mockResolvedValue(redirect("https://evil.example/steal"));
    await expect(downloadPobText(OK_URL, { fetchImpl: toUnknown })).rejects.toThrow(/evil\.example/);
    expect(toUnknown).toHaveBeenCalledTimes(1);

    const toHttp = vi.fn().mockResolvedValue(redirect("http://pobb.in/abc/raw"));
    await expect(downloadPobText(OK_URL, { fetchImpl: toHttp })).rejects.toThrow(/https/);
  });

  it("gives up on redirect loops", async () => {
    const fetchImpl = vi.fn().mockImplementation(async () => redirect(OK_URL));

    await expect(downloadPobText(OK_URL, { fetchImpl })).rejects.toThrow(/redirected too many times/);
  });

  it("rejects an oversize body that announces its length", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(textResponse("x", { headers: { "content-length": String(10 * 1024 * 1024) } }));

    await expect(downloadPobText(OK_URL, { fetchImpl, maxBytes: 1024 })).rejects.toThrow(/larger than/);
  });

  it("cuts off an oversize streamed body early", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(512));
      },
    });
    const fetchImpl = vi.fn().mockResolvedValue(new Response(stream, { status: 200 }));

    await expect(downloadPobText(OK_URL, { fetchImpl, maxBytes: 2048 })).rejects.toThrow(/larger than/);
    expect(pulled).toBeLessThan(20);
  });

  it("hits the deadline when the body stalls", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("<PathOf"));
      },
      pull: () => new Promise(() => {}),
    });
    const fetchImpl = vi.fn().mockResolvedValue(new Response(stream, { status: 200 }));

    await expect(downloadPobText(OK_URL, { fetchImpl, timeoutMs: 50 })).rejects.toThrow(/timed out/);
  });

  it("hits the deadline when the server never answers", async () => {
    const fetchImpl = vi.fn().mockImplementation(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_, reject) => {
          init.signal.addEventListener("abort", () => reject(Object.assign(new Error("x"), { name: "AbortError" })));
        }),
    );

    await expect(downloadPobText(OK_URL, { fetchImpl, timeoutMs: 50 })).rejects.toThrow(/timed out/);
  });

  it("reports HTTP errors and network failures", async () => {
    const notFound = vi.fn().mockResolvedValue(new Response("no", { status: 404 }));
    await expect(downloadPobText(OK_URL, { fetchImpl: notFound })).rejects.toThrow(/404/);

    const down = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    await expect(downloadPobText(OK_URL, { fetchImpl: down })).rejects.toThrow(/Could not connect/);
  });
});
