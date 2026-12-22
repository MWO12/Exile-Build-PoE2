// @vitest-environment jsdom
import { createElement, act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NumberField } from "@/components/poe2/NumberField";

/** A number typed digit by digit must not be limited, and stored, before it is complete. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let host: HTMLElement;

afterEach(async () => {
  await act(async () => root?.unmount());
  host.remove();
});

async function setup(initial: number) {
  const onChange = vi.fn();
  let setOutside!: (value: number) => void;
  function Host() {
    const [value, setValue] = useState(initial);
    setOutside = setValue;
    const store = (next: number) => {
      onChange(next);
      setValue(next);
    };
    return createElement(NumberField, { min: 3, max: 60, value, onChange: store });
  }

  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root!.render(createElement(Host)));
  const input = host.querySelector("input")!;
  await act(async () => input.focus());

  // Past React's own value tracking, as a key press does it.
  const setNative = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  const enter = (text: string) =>
    act(async () => {
      setNative.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  return {
    input,
    changeOutside: (value: number) => act(async () => setOutside(value)),
    stored: () => onChange.mock.calls.map(([value]) => value),
    enter,
    /** Clears the field, then adds one character after the other to what the field shows. */
    type: async (text: string) => {
      await enter("");
      for (const character of text) await enter(input.value + character);
    },
    leave: () => act(async () => input.blur()),
    pressEnter: () => act(async () => void input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))),
  };
}

describe("NumberField", () => {
  it("ends at 15 when 15 is typed with a minimum of 3, and stores nothing else on the way", async () => {
    const { input, stored, type, leave } = await setup(8);
    await type("15");
    expect(input.value).toBe("15");
    await leave();
    expect(input.value).toBe("15");
    expect(stored()).toEqual([15]);
  });

  it("falls back to the last value for an empty or invalid entry", async () => {
    const { input, stored, enter, leave } = await setup(8);
    // The browser reports an invalid entry such as "-" in a number input as empty.
    for (const text of ["", "-"]) {
      await act(async () => input.focus());
      await enter(text);
      await leave();
      expect(input.value).toBe("8");
    }
    expect(stored()).toEqual([]);
  });

  it("limits a number out of range when the field is left or Enter is pressed, not before", async () => {
    const { input, stored, type, leave, pressEnter } = await setup(8);
    await type("1");
    expect(input.value).toBe("1");
    expect(stored()).toEqual([]);
    await leave();
    expect(input.value).toBe("3");
    expect(stored()).toEqual([3]);

    await act(async () => input.focus());
    await enterLarge();
    await pressEnter();
    expect(input.value).toBe("60");
    expect(stored().at(-1)).toBe(60);

    async function enterLarge() {
      await type("99");
      expect(input.value).toBe("99");
    }
  });

  it("does not write the old value back when it changes from outside while the field has focus", async () => {
    const { input, stored, changeOutside, leave } = await setup(8);
    await changeOutside(20);
    expect(input.value).toBe("20");
    await leave();
    expect(stored()).toEqual([]);
  });
});
