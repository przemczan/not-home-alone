import type { ModuleEntry, Permission } from "@nothomealone/contracts";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modulesQueryKey } from "../../api/modules.ts";
import { i18n } from "../i18n.ts";
import type { ItemActionDialogProps, WebSurface } from "../surfaces.ts";
import { ItemActionsProvider } from "./item-actions-context.tsx";
import { useItemActions, type ItemActionsInput } from "./use-item-actions.tsx";

beforeEach(async () => {
  await i18n.changeLanguage("en");
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  act(() => {
    onlineManager.setOnline(true);
  });
  await i18n.changeLanguage("pl");
});

function Dialog({ title }: ItemActionDialogProps) {
  return <p>Sending {title}</p>;
}

/** A module offering an action on other modules' items, as chat offers Send to chat. */
const offering = (key: string, needs: Exclude<Permission, "none"> = "edit"): WebSurface => ({
  key,
  navLabelKey: `${key}:name`,
  navIcon: "message-circle",
  routes: () => [],
  itemAction: { labelKey: "chat:sendToChat.action", icon: "send", needs, Dialog },
});

const chat = offering("chat");

const sharedList: ItemActionsInput = {
  link: { module: "shopping-list", itemId: "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081" },
  title: "Groceries",
  private: false,
};

const entry = (key: string, permission: Permission, on = true): ModuleEntry => ({
  key,
  on,
  requires: [],
  permission,
});

/** The hook's answer, under the given surfaces, with the modules answered as given or loading. */
function actions(
  input: ItemActionsInput,
  surfaces: readonly WebSurface[],
  modules: readonly ModuleEntry[] | "loading",
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (modules === "loading") {
    // The modules never come.
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
  } else {
    queryClient.setQueryData(modulesQueryKey, { modules });
  }
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <ItemActionsProvider surfaces={surfaces}>{children}</ItemActionsProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
  return renderHook(() => useItemActions(input), { wrapper });
}

describe("useItemActions", () => {
  it("offers nothing while the modules load", () => {
    const { result } = actions(sharedList, [chat], "loading");
    expect(result.current.menuItems).toEqual([]);
    expect(result.current.dialog).toBeNull();
  });

  it.each([
    { state: "chat switched off", modules: [entry("chat", "edit", false)] },
    { state: "chat's permission none", modules: [entry("chat", "none")] },
    { state: "chat's permission view", modules: [entry("chat", "view")] },
    { state: "chat not listed", modules: [] },
  ])("offers nothing with $state", ({ modules }) => {
    const { result } = actions(sharedList, [chat], modules);
    expect(result.current.menuItems).toEqual([]);
  });

  it("offers nothing on a private item", () => {
    const { result } = actions({ ...sharedList, private: true }, [chat], [entry("chat", "edit")]);
    expect(result.current.menuItems).toEqual([]);
  });

  it("offers an action that takes private items on one, unless its link never opens", () => {
    const location = offering("location", "view");
    const surfaces: readonly WebSurface[] = [
      chat,
      { ...location, itemAction: { ...location.itemAction!, takesPrivateItems: true } },
    ];
    const modules = [entry("chat", "edit"), entry("location", "view")];
    const privateList = { ...sharedList, private: true };
    expect(actions(privateList, surfaces, modules).result.current.menuItems).toHaveLength(1);
    expect(
      actions({ ...privateList, linkable: false }, surfaces, modules).result.current.menuItems,
    ).toEqual([]);
  });

  it("offers one action with chat's permission edit, which opens its dialog", async () => {
    const { result } = actions(sharedList, [chat], [entry("chat", "edit")]);
    expect(result.current.menuItems).toHaveLength(1);
    const [item] = result.current.menuItems;
    expect(item).toMatchObject({ label: "Send to chat", disabled: false });

    act(() => {
      item?.onSelect?.();
    });
    await waitFor(() => {
      expect(result.current.dialog).not.toBeNull();
    });
    render(<>{result.current.dialog}</>);
    expect(screen.getByText("Sending Groceries")).toBeInTheDocument();
  });

  it("offers an action needing only view to a member who may view", () => {
    const { result } = actions(sharedList, [offering("chat", "view")], [entry("chat", "view")]);
    expect(result.current.menuItems).toHaveLength(1);
  });

  it("disables the action offline, saying it needs a connection", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const { result } = actions(sharedList, [chat], [entry("chat", "edit")]);
    const [item] = result.current.menuItems;
    expect(item?.disabled).toBe(true);
    render(<>{item?.label}</>);
    expect(screen.getByText("Send to chat")).toBeInTheDocument();
    expect(screen.getByText("Needs a connection")).toBeInTheDocument();
  });

  it("never offers the item's own module's action", () => {
    const { result } = actions(
      sharedList,
      [offering("shopping-list"), chat],
      [entry("shopping-list", "edit"), entry("chat", "edit")],
    );
    expect(result.current.menuItems).toHaveLength(1);

    const alone = actions(
      sharedList,
      [offering("shopping-list")],
      [entry("shopping-list", "edit")],
    );
    expect(alone.result.current.menuItems).toEqual([]);
  });

  it("offers nothing without an ItemActionsProvider", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(modulesQueryKey, { modules: [entry("chat", "edit")] });
    const { result } = renderHook(() => useItemActions(sharedList), {
      wrapper: ({ children }: { readonly children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    });
    expect(result.current.menuItems).toEqual([]);
  });
});
