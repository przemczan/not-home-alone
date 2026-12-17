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
  it("starts open with nothing stored", () => {
    expect(shown()).toBe(true);
  });

  it("stays closed for a member who closed it", () => {
    window.localStorage.setItem(SHOW_BOUGHT_STORAGE_KEY, "false");
    expect(shown()).toBe(false);
  });

  it("starts open once stored open while it started closed", () => {
    window.localStorage.setItem(SHOW_BOUGHT_STORAGE_KEY, "true");
    expect(shown()).toBe(true);
  });

  it("stores closing, and removes the key on opening", () => {
    const { result } = renderHook(() => useShowBought());

    act(() => {
      result.current[1](false);
    });
    expect(result.current[0]).toBe(false);
    expect(window.localStorage.getItem(SHOW_BOUGHT_STORAGE_KEY)).toBe("false");

    act(() => {
      result.current[1](true);
    });
    expect(result.current[0]).toBe(true);
    expect(window.localStorage.getItem(SHOW_BOUGHT_STORAGE_KEY)).toBeNull();
  });
});
