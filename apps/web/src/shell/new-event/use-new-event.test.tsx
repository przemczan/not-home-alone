import type { ModuleEntry, Permission } from "@nothomealone/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { modulesQueryKey } from "../../api/modules.ts";
import { ItemActionsProvider } from "../item-actions/item-actions-context.tsx";
import type { NewEventSlot, WebSurface } from "../surfaces.ts";
import { useNewEvent } from "./use-new-event.ts";

const slot: NewEventSlot = {
  labelKey: "events:make",
  icon: "calendar",
  needs: "edit",
  target: ({ start }) => ({ href: `/events/new?at=${start}`, state: {} }),
};

const events: WebSurface = {
  key: "events",
  navLabelKey: "events:name",
  navIcon: "calendar",
  routes: () => [],
  newEvent: slot,
};

/** The hook's answer with the offering module at the given permission, on or off. */
function offered(permission: Permission, on = true) {
  const entry: ModuleEntry = { key: "events", on, requires: [], permission };
  const queryClient = new QueryClient();
  queryClient.setQueryData(modulesQueryKey, { modules: [entry] });
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ItemActionsProvider surfaces={[events]}>{children}</ItemActionsProvider>
    </QueryClientProvider>
  );
  return renderHook(() => useNewEvent(), { wrapper }).result.current;
}

describe("useNewEvent", () => {
  it("offers the form to a member with edit on the module", () => {
    expect(offered("edit")).toBe(slot);
  });

  it("offers nothing while the module is off or view only", () => {
    expect(offered("edit", false)).toBeUndefined();
    expect(offered("view")).toBeUndefined();
  });
});
