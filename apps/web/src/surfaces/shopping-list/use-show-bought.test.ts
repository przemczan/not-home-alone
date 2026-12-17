import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SHOW_BOUGHT_STORAGE_KEY, useShowBought } from "./use-show-bought.ts";

afterEach(() => {
  window.localStorage.clear();
});

function shown(): boolean {
  return renderHook(() => useShowBought()).result.current[0];
}

describe("the Bought group's open state", () => {
  it("starts closed with nothing stored", () => {
    expect(shown()).toBe(false);
  });

  it("stays closed for a member who hid bought items before the group folded", () => {
    window.localStorage.setItem(SHOW_BOUGHT_STORAGE_KEY, "false");
    expect(shown()).toBe(false);
  });

  it("starts open once stored open", () => {
    window.localStorage.setItem(SHOW_BOUGHT_STORAGE_KEY, "true");
    expect(shown()).toBe(true);
  });

  it("stores opening, and removes the key on closing", () => {
    const { result } = renderHook(() => useShowBought());

    act(() => {
      result.current[1](true);
    });
    expect(result.current[0]).toBe(true);
    expect(window.localStorage.getItem(SHOW_BOUGHT_STORAGE_KEY)).toBe("true");

    act(() => {
      result.current[1](false);
    });
    expect(result.current[0]).toBe(false);
    expect(window.localStorage.getItem(SHOW_BOUGHT_STORAGE_KEY)).toBeNull();
  });
});
