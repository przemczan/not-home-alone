import type { ModuleEntry, Permission } from "@nothomealone/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { modulesQueryKey } from "../../api/modules.ts";
import { ItemActionsProvider } from "../item-actions/item-actions-context.tsx";
import type { PlacePickerProps, WebSurface } from "../surfaces.ts";
import { usePlacePicker } from "./use-place-picker.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

function Picker(_props: PlacePickerProps) {
  return null;
}

function OtherPicker(_props: PlacePickerProps) {
  return null;
}

/** A module offering a place picker to other modules' forms. */
const offering = (
  key: string,
  needs: Exclude<Permission, "none"> = "view",
  component = Picker,
): WebSurface => ({
  key,
  navLabelKey: `${key}:name`,
  navIcon: "map-pin",
  routes: () => [],
  placePicker: { needs, Picker: component },
});

const places = offering("places");

const entry = (key: string, permission: Permission, on = true): ModuleEntry => ({
  key,
  on,
  requires: [],
  permission,
});

/** The hook's answer, under the given surfaces, with the modules answered as given or loading. */
function picker(surfaces: readonly WebSurface[], modules: readonly ModuleEntry[] | "loading") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (modules === "loading") {
    // The modules never come.
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
  } else {
    queryClient.setQueryData(modulesQueryKey, { modules });
  }
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ItemActionsProvider surfaces={surfaces}>{children}</ItemActionsProvider>
    </QueryClientProvider>
  );
  return renderHook(() => usePlacePicker(), { wrapper }).result.current;
}

describe("usePlacePicker", () => {
  it("offers none while the modules load", () => {
    expect(picker([places], "loading")).toBeUndefined();
  });

  it.each([
    { state: "the module switched off", modules: [entry("places", "edit", false)] },
    { state: "the module's permission none", modules: [entry("places", "none")] },
    { state: "the module not listed", modules: [] },
  ])("offers none with $state", ({ modules }) => {
    expect(picker([places], modules)).toBeUndefined();
  });

  it("offers the picker to a member whose permission meets its needs", () => {
    expect(picker([places], [entry("places", "view")])?.Picker).toBe(Picker);
    expect(picker([places], [entry("places", "edit")])?.Picker).toBe(Picker);
  });

  it("offers none to a member with view when the picker needs edit", () => {
    expect(picker([offering("places", "edit")], [entry("places", "view")])).toBeUndefined();
  });

  it("offers the first open module's picker", () => {
    const surfaces = [offering("closed", "view", OtherPicker), places];
    const modules = [entry("closed", "view", false), entry("places", "view")];
    expect(picker(surfaces, modules)?.Picker).toBe(Picker);
  });

  it("offers none without an ItemActionsProvider", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(modulesQueryKey, { modules: [entry("places", "view")] });
    const { result } = renderHook(() => usePlacePicker(), {
      wrapper: ({ children }: { readonly children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });
    expect(result.current).toBeUndefined();
  });
});
