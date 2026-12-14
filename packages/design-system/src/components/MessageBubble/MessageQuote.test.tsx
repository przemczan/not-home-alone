import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MessageQuote } from "./MessageQuote.tsx";

describe("MessageQuote", () => {
  it("shows the author over the excerpt, clamped to two lines, not as a button", () => {
    render(<MessageQuote author="Anna">{"Who's picking up Ola?\nI can't"}</MessageQuote>);
    expect(screen.getByText("Anna").classList).toContain("font-semibold");
    const excerpt = screen.getByText(/Who's picking up Ola/);
    expect(excerpt.classList).toContain("line-clamp-2");
    expect(excerpt.classList).toContain("whitespace-pre-wrap");
    expect(screen.queryByRole("button")).toBeNull();
    // The accent's edge, never the author's member colour (decision 0007).
    expect(excerpt.parentElement?.classList).toContain("border-indicator");
    expect(excerpt.parentElement?.className).not.toMatch(/member-/);
  });

  it("shows a deleted original muted, in place of the excerpt", () => {
    render(
      <MessageQuote author="Anna" deleted="Message deleted">
        Secret
      </MessageQuote>,
    );
    expect(screen.getByText("Message deleted").classList).toContain("text-subtle-foreground");
    expect(screen.queryByText("Secret")).toBeNull();
  });

  it("is a named button with onClick, by mouse and keyboard", async () => {
    const onClick = vi.fn<() => void>();
    render(
      <MessageQuote author="Anna" onClick={onClick} label="Go to Anna's message">
        Hi
      </MessageQuote>,
    );
    const button = screen.getByRole("button", { name: "Go to Anna's message" });
    // The label names the action; the author and excerpt shown still reach a screen reader.
    const described = (button.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toEqual(["Anna", "Hi"]);
    await userEvent.click(button);
    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("reads on the accent fill of an own bubble", () => {
    render(
      <MessageQuote author="Anna" tone="on-accent" deleted="Message deleted">
        Hi
      </MessageQuote>,
    );
    const deleted = screen.getByText("Message deleted");
    expect(deleted.classList).toContain("text-brand-foreground/75");
    expect(deleted.parentElement?.classList).toContain("text-brand-foreground");
  });
});
