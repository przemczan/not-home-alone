import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CommentList, type CommentListItem, type CommentListProps } from "./CommentList.tsx";

const names: Readonly<Record<string, string>> = { m_ann: "Ann Lee", m_bo: "Bo (removed)" };

const items: readonly CommentListItem[] = [
  {
    id: "c_1",
    author: { name: "Marta Kowalska", color: "teal" },
    time: "09:15",
    dateTime: "2026-12-13T09:15:00Z",
    segments: [
      { kind: "mention", memberId: "m_ann" },
      { kind: "text", text: " can you take this?\nIt's due Friday." },
    ],
    canDelete: true,
  },
  {
    id: "c_2",
    author: { name: "Ann Lee", avatarUrl: "/avatars/ann.png" },
    time: "14:02",
    dateTime: "2026-12-13T14:02:00Z",
    segments: [
      { kind: "text", text: "Yes, with " },
      { kind: "mention", memberId: "m_bo" },
      { kind: "text", text: " and " },
      { kind: "mention", memberId: "m_gone" },
    ],
    canDelete: false,
  },
];

function renderList(props: Partial<CommentListProps> = {}) {
  const onDelete = vi.fn<(id: string) => void>();
  render(
    <CommentList
      items={items}
      resolveMention={(memberId) => names[memberId]}
      unknownMentionLabel="Unknown member"
      onDelete={onDelete}
      deleteLabel="Delete comment"
      emptyText="No comments yet."
      {...props}
    />,
  );
  return { onDelete };
}

describe("CommentList", () => {
  it("lists the comments in the order given, each with avatar, author and time", () => {
    renderList();
    const list = screen.getByRole("list");
    expect(list.tagName).toBe("OL");
    const [first, second] = within(list).getAllByRole("listitem");
    expect(
      within(first!)
        .getByRole("img", { name: "Marta Kowalska" })
        .style.getPropertyValue("--nha-member-strong"),
    ).toBe("var(--nha-member-teal)");
    expect(within(first!).getByText("Marta Kowalska").tagName).toBe("STRONG");
    const time = within(first!).getByText("09:15");
    expect(time.tagName).toBe("TIME");
    expect(time.getAttribute("datetime")).toBe("2026-12-13T09:15:00Z");
    expect(within(second!).getByRole("img", { name: "Ann Lee" })).toBeTruthy();
  });

  it("shows the text with its line breaks kept and mentions as @Name badges", () => {
    renderList();
    const [first] = screen.getAllByRole("listitem");
    const body = within(first!).getByText(/can you take this\?/);
    expect(body.textContent).toBe("@Ann Lee can you take this?\nIt's due Friday.");
    expect(body.classList.contains("whitespace-pre-wrap")).toBe(true);
    expect(within(body).getByText("@Ann Lee").closest(".rounded-xs")).not.toBeNull();
  });

  it("shows a mention's label as given, and the fallback for an unknown member", () => {
    renderList();
    const [, second] = screen.getAllByRole("listitem");
    expect(within(second!).getByText("@Bo (removed)")).toBeTruthy();
    expect(within(second!).getByText("@Unknown member")).toBeTruthy();
  });

  it("shows text as it is, never as Markdown or links", () => {
    renderList({
      items: [
        {
          ...items[0]!,
          segments: [{ kind: "text", text: "**bold** www.nothomealone.test/help <b>x</b>" }],
        },
      ],
    });
    expect(screen.getByText("**bold** www.nothomealone.test/help <b>x</b>")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("has a delete button only on comments that can be deleted", async () => {
    const { onDelete } = renderList();
    const [first, second] = screen.getAllByRole("listitem");
    expect(within(second!).queryByRole("button")).toBeNull();
    await userEvent.click(within(first!).getByRole("button", { name: "Delete comment" }));
    expect(onDelete).toHaveBeenCalledWith("c_1");
  });

  it("shows the empty text and no list when there are no comments", () => {
    renderList({ items: [] });
    expect(screen.getByText("No comments yet.")).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
