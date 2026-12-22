// @vitest-environment jsdom
import { createElement, act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZoneCardSettingsPanel, ZoneCardView, ZoneHotkeyHint, useZoneCard } from "@/components/poe2/ZoneCard";
import { hotkeyStatus, publishHotkeys } from "@/services/hotkey-state";
import { AppStoreProvider } from "@/store/app-store";
import { normalizeZoneCards } from "@/store/app-store";
import { I18nProvider, setLocale, SUPPORTED_LOCALES } from "@/i18n";
import type { ZoneData } from "@/domain/zones";
import fixture from "./fixtures/zones/test-fixture.json";

/** P11: what the card says for a known, an unknown and a safe area, when it appears, and its hotkey hint. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const zone = fixture.zones[0] as unknown as ZoneData;
const config = { "zone-card": "CommandOrControl+Shift+Z" } as HotkeyState["config"];

const mount = () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const render = (node: ReactNode) => act(async () => root.render(createElement(I18nProvider, null, node)));
  return { host, render, unmount: () => act(async () => root.unmount()) };
};

afterEach(() => {
  setLocale("en");
  window.localStorage.clear();
});

describe("ZoneCardView", () => {
  it("shows every variant with a schema, the rules, tells and the waypoint of a known zone", async () => {
    const { host, render } = mount();
    await render(createElement(ZoneCardView, { area: { id: "TEST_FIXTURE_ZONE", level: 3 }, zone, locale: "en" }));
    expect(host.querySelectorAll(".eb-zone-schema")).toHaveLength(3);
    expect(host.textContent).toContain("Test Fixture Zone");
    expect(host.textContent).toContain("Test rule: the exit is opposite the entry");
    expect(host.textContent).toContain("Test waypoint");
    expect(host.textContent).toContain("Not yet checked in the game.");
    expect(host.textContent).toContain("Zone level 3");
    expect(host.textContent).not.toContain("No data yet");
  });

  it("uses the German texts for the German locale", async () => {
    setLocale("de");
    const { host, render } = mount();
    await render(createElement(ZoneCardView, { area: { id: "TEST_FIXTURE_ZONE", level: 3 }, zone, locale: "de" }));
    expect(host.textContent).toContain("Testregel: Ausgang gegenüber dem Eingang");
    expect(host.textContent).toContain("Noch nicht im Spiel geprüft.");
  });

  it("names the directions in the language of the interface, on the compass and in the variants", async () => {
    const letters = async (locale: (typeof SUPPORTED_LOCALES)[number]["value"]) => {
      setLocale(locale);
      const { host, render, unmount } = mount();
      const variants = [{ ...zone.variants[0], entry: "E", exit: "SW" } as ZoneData["variants"][number]];
      await render(createElement(ZoneCardView, { area: { id: "TEST_FIXTURE_ZONE", level: 3 }, zone: { ...zone, variants }, locale }));
      const compass = [...host.querySelectorAll(".eb-zone-letter")].map((letter) => letter.textContent).join(" ");
      const variant = host.querySelector(".eb-zone-variant-list span")?.textContent;
      await unmount();
      return { compass, variant };
    };

    // North, east, south, west.
    const english = await letters("en");
    expect(english.compass).toBe("N E S W");
    expect(english.variant).toContain("E → SW");
    const german = await letters("de");
    expect(german.compass).toBe("N O S W");
    expect(german.variant).toContain("O → SW");
    expect((await letters("pt-BR")).compass).toBe("N L S O");
    expect((await letters("ru")).variant).toContain("В → ЮЗ");
    for (const { value } of SUPPORTED_LOCALES) expect(new Set((await letters(value)).compass.split(" ")).size, value).toBe(4);
  });

  it("says 'no data yet' for an unknown zone and for a known one without notes", async () => {
    const { host, render } = mount();
    await render(createElement(ZoneCardView, { area: { id: "G9_unknown", name: "Somewhere", level: 40 }, locale: "en" }));
    expect(host.textContent).toContain("No data yet");
    expect(host.textContent).toContain("G9_unknown");
    expect(host.querySelector(".eb-zone-schema")).toBeNull();

    await render(createElement(ZoneCardView, { area: { id: "G1_2", name: "Clearfell", level: 2 }, zone: { ...zone, variants: [], rules: [], tells: [], pois: [] }, locale: "en" }));
    expect(host.textContent).toContain("No data yet");
    expect(host.textContent).toContain("No layout notes for this zone yet");
  });

  it("shows nothing about layout in a town", async () => {
    const { host, render } = mount();
    await render(createElement(ZoneCardView, { area: { id: "G1_town", name: "Clearfell Encampment", level: 1 }, locale: "en" }));
    expect(host.textContent).toContain("Town or hideout");
    expect(host.textContent).not.toContain("No data yet");
  });

  it("names the planned loadout from the level in its title, and offers the guide link for act 1 only", async () => {
    const { host, render } = mount();
    const specs = [{ id: "1", title: "Level 45 · Campaign", levelHint: 45 }];
    await render(createElement(ZoneCardView, { area: { id: "G1_2", name: "Clearfell", level: 50 }, locale: "en", specs }));
    expect(host.textContent).toContain("Your plan: Campaign (from level 45)");
    const link = host.querySelector("a");
    expect(link?.getAttribute("href")).toBe("https://mobalytics.gg/poe-2/guides/campaign-layout-act-1");
    expect(link?.getAttribute("target")).toBe("_blank");

    await render(createElement(ZoneCardView, { area: { id: "G2_1", name: "Vastiri Outskirts", level: 20 }, locale: "en" }));
    expect(host.querySelector("a")).toBeNull();
  });
});

describe("zone card settings", () => {
  it("keeps the time between 3 and 60 seconds and enables by default", () => {
    expect(normalizeZoneCards()).toEqual({ enabled: true, seconds: 8 });
    expect(normalizeZoneCards({ seconds: 1 }).seconds).toBe(3);
    expect(normalizeZoneCards({ seconds: 500 }).seconds).toBe(60);
    expect(normalizeZoneCards({ seconds: Number.NaN }).seconds).toBe(8);
    expect(normalizeZoneCards({ enabled: false }).enabled).toBe(false);
  });
});

describe("hotkey hint of the zone card", () => {
  afterEach(() => act(async () => publishHotkeys(null)));

  it("says bound, refused and unset like the Hotkeys menu", async () => {
    expect(hotkeyStatus({ config, failed: ["zone-card"] }, "zone-card")).toEqual({ status: "failed", key: "Ctrl + Shift + Z" });
    const { host, render } = mount();
    await render(createElement(ZoneHotkeyHint));
    await act(async () => publishHotkeys({ config, failed: [] }));
    expect(host.textContent).toContain("Ctrl + Shift + Z shows or hides");
    await act(async () => publishHotkeys({ config, failed: ["zone-card"] }));
    expect(host.textContent).toContain("Ctrl + Shift + Z could not be bound");
    expect(host.querySelector(".is-warning")).not.toBeNull();
    await act(async () => publishHotkeys({ config: { ...config, "zone-card": "" }, failed: [] }));
    expect(host.textContent).toContain("not set");
  });

  it("shows the warning in the settings panel too", async () => {
    const { host, render } = mount();
    await render(createElement(AppStoreProvider, null, createElement(ZoneCardSettingsPanel)));
    await act(async () => publishHotkeys({ config, failed: ["zone-card"] }));
    expect(host.querySelector(".is-warning")?.textContent).toContain("could not be bound");
  });
});

describe("useZoneCard", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function Probe({ areaId, hasStatus, expose }: { areaId?: string; hasStatus: boolean; expose: (api: ReturnType<typeof useZoneCard>) => void }) {
    expose(useZoneCard(areaId, hasStatus));
    return null;
  }

  async function setup(hasStatus = true) {
    let api!: ReturnType<typeof useZoneCard>;
    const { render } = mount();
    const rerender = (areaId?: string, hasStatus = true) =>
      render(createElement(AppStoreProvider, null, createElement(Probe, { areaId, hasStatus, expose: (next: typeof api) => (api = next) })));
    await rerender(hasStatus ? "G1_1" : undefined, hasStatus);
    return { rerender, get: () => api };
  }

  it("shows nothing for the zone the game is already in, then a card after a change, hidden after the time", async () => {
    const { rerender, get } = await setup();
    expect(get().visible).toBe(false);
    await rerender("G1_2");
    expect(get().visible).toBe(true);
    await act(async () => void vi.advanceTimersByTime(7900));
    expect(get().visible).toBe(true);
    await act(async () => void vi.advanceTimersByTime(200));
    expect(get().visible).toBe(false);
  });

  it("does not take the first status of the log for a zone change", async () => {
    // As in the overlay: no zone while the log is being read, then the zone the game is already in.
    const { rerender, get } = await setup(false);
    await rerender("G1_1");
    expect(get().visible).toBe(false);
    await rerender("G1_2");
    expect(get().visible).toBe(true);
  });

  it("shows the card for the first zone after a status that had none", async () => {
    const { rerender, get } = await setup(false);
    await rerender(undefined);
    expect(get().visible).toBe(false);
    await rerender("G1_1");
    expect(get().visible).toBe(true);
  });

  it("shows no card when entering a town and removes one that is open", async () => {
    const { rerender, get } = await setup();
    await rerender("G1_2");
    expect(get().visible).toBe(true);
    await rerender("G1_town");
    expect(get().visible).toBe(false);
  });

  it("toggles with the hotkey, and shows a card nobody could see", async () => {
    const { get } = await setup();
    await act(async () => get().toggle(false));
    expect(get().visible).toBe(true);
    await act(async () => get().toggle(false));
    expect(get().visible).toBe(false);
    await act(async () => get().toggle(false));
    await act(async () => get().toggle(true));
    expect(get().visible).toBe(true);
  });
});
