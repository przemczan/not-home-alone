import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Avatar } from "../Avatar/index.ts";
import { IconButton } from "../IconButton/index.ts";
import { Icon } from "../Icon/index.ts";
import { MessageBubble } from "./MessageBubble.tsx";
import { MessageQuote } from "./MessageQuote.tsx";

describe("MessageBubble", () => {
  it("shows another's message on the left, neutral, with the sender's avatar, name and time", () => {
    const { container } = render(
      <MessageBubble
        side="other"
        sender={{ name: "Ben Nowak", avatar: <Avatar name="Ben Nowak" color="green" /> }}
        time="14:02"
        dateTime="2026-12-13T14:02:00Z"
      >
        {"On my way\nfive minutes"}
      </MessageBubble>,
    );
    expect(container.firstElementChild?.classList).not.toContain("flex-row-reverse");
    expect(screen.getByRole("img", { name: "Ben Nowak" })).toBeTruthy();
    expect(screen.getByText("Ben Nowak").tagName).toBe("STRONG");
    const time = screen.getByText("14:02");
    expect(time.tagName).toBe("TIME");
    expect(time.getAttribute("datetime")).toBe("2026-12-13T14:02:00Z");
    const text = screen.getByText(/On my way/);
    expect(text.textContent).toBe("On my way\nfive minutes");
    expect(text.classList).toContain("whitespace-pre-wrap");
    expect(text.classList).toContain("bg-card");
    // The bubble and the name carry no member colour (decision 0007).
    expect(text.className).not.toMatch(/member-/);
    expect(screen.getByText("Ben Nowak").className).not.toMatch(/member-/);
  });

  it("shows the viewer's own on the right, on the accent fill, without a sender", () => {
    const { container } = render(
      <MessageBubble
        side="own"
        sender={{ name: "Anna", avatar: <Avatar name="Anna" /> }}
        time="14:05"
        dateTime="2026-12-13T14:05:00Z"
      >
        See you
      </MessageBubble>,
    );
    expect(container.firstElementChild?.classList).toContain("flex-row-reverse");
    const text = screen.getByText("See you");
    expect(text.classList).toContain("bg-brand");
    expect(text.classList).toContain("text-brand-foreground");
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText("Anna")).toBeNull();
  });

  it("heads a group with the sender's name, avatar and time, and joins the bubbles after it", () => {
    const sender = { name: "Ben Nowak", avatar: <Avatar name="Ben Nowak" /> };
    const { rerender } = render(
      <MessageBubble side="other" grouped="first" sender={sender} time="14:02" dateTime="t">
        First
      </MessageBubble>,
    );
    expect(screen.getByText("Ben Nowak")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Ben Nowak" })).toBeTruthy();
    expect(screen.getByText("First").classList).toContain("rounded-bl-xs");

    rerender(
      <MessageBubble side="other" grouped="middle" sender={sender} time="14:03" dateTime="t">
        Middle
      </MessageBubble>,
    );
    expect(screen.queryByText("Ben Nowak")).toBeNull();
    expect(screen.queryByRole("img", { name: "Ben Nowak" })).toBeNull();
    expect(screen.getByText("Middle").classList).toContain("rounded-l-xs");
    // Its time shows beside the bubble while the message is pointed at or focused.
    expect(screen.getByText("14:03").parentElement?.classList).toContain("opacity-0");

    rerender(
      <MessageBubble side="own" grouped="last" time="14:04" dateTime="t">
        Last
      </MessageBubble>,
    );
    expect(screen.getByText("Last").classList).toContain("rounded-tr-xs");
  });

  it("marks an edited message beside its time", () => {
    render(
      <MessageBubble side="own" time="14:05" dateTime="2026-12-13T14:05:00Z" edited="edited">
        See you soon
      </MessageBubble>,
    );
    expect(screen.getByText("edited")).toBeTruthy();
    expect(screen.getByText("See you soon")).toBeTruthy();
  });

  it("shows a deleted message, muted, in place of its text, with no edited mark", () => {
    render(
      <MessageBubble
        side="other"
        sender={{ name: "Ben" }}
        time="14:05"
        dateTime="2026-12-13T14:05:00Z"
        edited="edited"
        deleted="Message deleted"
      >
        Secret
      </MessageBubble>,
    );
    const shown = screen.getByText("Message deleted");
    expect(shown.classList).toContain("text-subtle-foreground");
    expect(shown.classList).not.toContain("bg-card");
    expect(screen.queryByText("Secret")).toBeNull();
    expect(screen.queryByText("edited")).toBeNull();
  });

  it("puts the actions beside the bubble", () => {
    render(
      <MessageBubble
        side="other"
        sender={{ name: "Ben" }}
        time="14:05"
        dateTime="2026-12-13T14:05:00Z"
        actions={<IconButton label="Message actions" icon={<Icon name="more-horizontal" />} />}
      >
        Hello
      </MessageBubble>,
    );
    expect(screen.getByRole("button", { name: "Message actions" })).toBeTruthy();
  });

  it("shows a quote inside the bubble, above the text, kept out of a deleted message", () => {
    const { rerender } = render(
      <MessageBubble
        side="own"
        time="14:05"
        dateTime="2026-12-13T14:05:00Z"
        quote={<MessageQuote author="Ben">Who takes Ola?</MessageQuote>}
      >
        I do
      </MessageBubble>,
    );
    const bubble = screen.getByText("I do");
    expect(bubble.classList).toContain("whitespace-pre-wrap");
    expect(bubble.contains(screen.getByText("Who takes Ola?"))).toBe(true);
    expect(bubble.firstElementChild?.textContent).toBe("BenWho takes Ola?");
    rerender(
      <MessageBubble
        side="own"
        time="14:05"
        dateTime="2026-12-13T14:05:00Z"
        quote={<MessageQuote author="Ben">Who takes Ola?</MessageQuote>}
        deleted="Message deleted"
      >
        I do
      </MessageBubble>,
    );
    expect(screen.queryByText("Who takes Ola?")).toBeNull();
  });

  it("puts the reactions under the bubble, on its side", () => {
    render(
      <MessageBubble
        side="own"
        time="14:05"
        dateTime="2026-12-13T14:05:00Z"
        reactions={<div role="group" aria-label="Reactions" />}
      >
        See you
      </MessageBubble>,
    );
    const reactions = screen.getByRole("group", { name: "Reactions" });
    const column = reactions.parentElement?.parentElement;
    expect(column?.classList).toContain("items-end");
    expect(column?.lastElementChild).toBe(reactions.parentElement);
  });

  it("marks a pinned message beside its time, and none otherwise", () => {
    const { rerender } = render(
      <MessageBubble side="other" time="14:05" dateTime="2026-12-13T14:05:00Z" pinned="Pinned">
        Bins on Tuesday
      </MessageBubble>,
    );
    const pin = screen.getByRole("img", { name: "Pinned" });
    expect(pin.nextElementSibling?.querySelector("time")).not.toBeNull();
    expect(pin.querySelector("svg")).not.toBeNull();
    rerender(
      <MessageBubble side="other" time="14:05" dateTime="2026-12-13T14:05:00Z">
        Bins on Tuesday
      </MessageBubble>,
    );
    expect(screen.queryByRole("img", { name: "Pinned" })).toBeNull();
  });

  it("rings a highlighted bubble, never in a member colour, and passes an id through", () => {
    const { container } = render(
      <MessageBubble
        id="msg_12"
        side="other"
        time="14:05"
        dateTime="2026-12-13T14:05:00Z"
        highlighted
      >
        Found it
      </MessageBubble>,
    );
    expect(container.firstElementChild?.id).toBe("msg_12");
    const bubble = screen.getByText("Found it");
    expect(bubble.classList).toContain("ring-2");
    expect(bubble.hasAttribute("data-highlighted")).toBe(true);
    expect(bubble.className).not.toMatch(/member-/);
  });
});
