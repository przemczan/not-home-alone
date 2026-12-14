import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { MentionSegment } from "../MentionInput/index.ts";
import { MentionText } from "./MentionText.tsx";

const names = new Map([
  ["m_ann", "Ann Lee"],
  ["m_bo", "Bo (removed)"],
]);
const segments: readonly MentionSegment[] = [
  { kind: "mention", memberId: "m_ann" },
  { kind: "text", text: " and " },
  { kind: "mention", memberId: "m_bo" },
  { kind: "text", text: ", ask " },
  { kind: "mention", memberId: "m_gone" },
  { kind: "text", text: "\nthanks" },
];

function renderText(props: { selfMemberId?: string; tone?: "default" | "on-accent" } = {}) {
  return render(
    <p data-testid="body" className="whitespace-pre-wrap">
      <MentionText
        segments={segments}
        resolveMention={(id) => names.get(id)}
        unknownMentionLabel="Unknown member"
        {...props}
      />
    </p>,
  );
}

describe("MentionText", () => {
  it("shows the text as typed and each mention as @Name, or the unknown label", () => {
    renderText();
    expect(screen.getByTestId("body").textContent).toBe(
      "@Ann Lee and @Bo (removed), ask @Unknown member\nthanks",
    );
    expect(screen.getByText("@Ann Lee").tagName).toBe("SPAN");
    expect(screen.getByText("@Bo (removed)")).toBeTruthy();
    expect(screen.getByText("@Unknown member")).toBeTruthy();
  });

  it("marks mentions in the accent, never in a member colour", () => {
    renderText();
    const mention = screen.getByText("@Ann Lee");
    expect(mention.classList).toContain("bg-accent-subtle");
    expect(mention.classList).toContain("text-accent-subtle-fg");
    expect(mention.className).not.toMatch(/member-/);
  });

  it("shows a mention of the viewer stronger, filled", () => {
    renderText({ selfMemberId: "m_ann" });
    const self = screen.getByText("@Ann Lee");
    expect(self.classList).toContain("bg-accent-fill");
    expect(self.classList).toContain("font-semibold");
    const other = screen.getByText("@Bo (removed)");
    expect(other.classList).toContain("bg-accent-subtle");
    expect(other.classList).not.toContain("font-semibold");
  });

  it("reads on the accent fill of an own bubble", () => {
    renderText({ tone: "on-accent", selfMemberId: "m_bo" });
    const other = screen.getByText("@Ann Lee");
    expect(other.classList).toContain("text-fg-on-accent");
    expect(other.classList).not.toContain("bg-accent-subtle");
    const self = screen.getByText("@Bo (removed)");
    expect(self.classList).toContain("bg-fg-on-accent");
    expect(self.classList).toContain("text-accent-fill");
  });
});
