import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";
import { membersQueryKey } from "./api/members.ts";
import { i18n } from "./shell/i18n.ts";
import { MadeThroughLines, MadeThroughMark, type MadeThrough } from "./shell/made-through.tsx";

const annaId = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const claude = { id: "c2", name: "Claude", memberId: annaId };
const homeAssistant = { id: "c1", name: "Home Assistant", memberId: null };

beforeEach(async () => {
  await i18n.changeLanguage("en");
});

function show(item: MadeThrough) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  queryClient.setQueryData(membersQueryKey, {
    members: [{ id: annaId, displayName: "Anna", state: "active" }],
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MadeThroughMark item={item} />
      <MadeThroughLines item={item} />
    </QueryClientProvider>,
  );
}

it("names the member with their assistant, an app alone, and marks the last of the two", () => {
  show({ addedThrough: homeAssistant, changedThrough: claude });

  expect(screen.getByText("Added by Home Assistant")).toBeVisible();
  expect(screen.getByText("Changed by Anna through Claude")).toBeVisible();
  expect(screen.getByRole("img", { name: "Changed by Anna through Claude" })).toBeVisible();
});

it("shows nothing for an item no connection made", () => {
  const { container } = show({});

  expect(container).toBeEmptyDOMElement();
});
