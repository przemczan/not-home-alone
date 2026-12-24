import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Avatar } from "../Avatar/index.ts";
import { IconButton } from "../IconButton/index.ts";
import { Icon } from "../Icon/index.ts";
import { ChatMessage } from "./ChatMessage.tsx";
import { MessageQuote } from "./MessageQuote.tsx";

const ben = { name: "Ben Nowak", avatar: <Avatar name="Ben Nowak" color="green" /> };

describe("ChatMessage", () => {
  it("shows the sender's avatar, name and time, then the text, with no member colour", () => {
    render(
      <ChatMessage sender={ben} time="14:02" dateTime="2026-12-13T14:02:00Z">
        {"On my way\nfive minutes"}
      </ChatMessage>,
    );
    expect(screen.getByRole("img", { name: "Ben Nowak" })).toBeTruthy();
    const name = screen.getByText("Ben Nowak");
    expect(name.tagName).toBe("STRONG");
    expect(name.classList).toContain("text-foreground");
    const time = screen.getByText("14:02");
    expect(time.tagName).toBe("TIME");
    expect(time.getAttribute("datetime")).toBe("2026-12-13T14:02:00Z");
    const text = screen.getByText(/On my way/);
    expect(text.textContent).toBe("On my way\nfive minutes");
    expect(text.classList).toContain("whitespace-pre-wrap");
    // The text and the name carry no member colour (decision 0007).
    expect(text.className).not.toMatch(/member-|bg-/);
    expect(name.className).not.toMatch(/member-/);
  });

  it("shows the viewer's own in the same row, with their name in Ember and no fill", () => {
    const { container } = render(
      <ChatMessage
        own
        sender={{ name: "Anna", avatar: <Avatar name="Anna" /> }}
        time="14:05"
        dateTime="2026-12-13T14:05:00Z"
      >
        See you
      </ChatMessage>,
    );
    expect(screen.getByRole("img", { name: "Anna" })).toBeTruthy();
    expect(screen.getByText("Anna").classList).toContain("text-brand-subtle-foreground");
    expect(container.firstElementChild?.className).not.toMatch(/bg-brand|flex-row-reverse/);
    expect(screen.getByText("See you").className).not.toMatch(/bg-/);
  });

  it("heads a group with the sender's name and avatar, and shows the others' time on hover", () => {
    const { rerender } = render(
      <ChatMessage grouped="first" sender={ben} time="14:02" dateTime="t">
        First
      </ChatMessage>,
    );
    expect(screen.getByText("Ben Nowak")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Ben Nowak" })).toBeTruthy();

    rerender(
      <ChatMessage grouped="middle" sender={ben} time="14:03" dateTime="t">
        Middle
      </ChatMessage>,
    );
    expect(screen.queryByText("Ben Nowak")).toBeNull();
    expect(screen.queryByRole("img", { name: "Ben Nowak" })).toBeNull();
    // Its time shows in the avatar's place while the message is pointed at or focused.
    expect(screen.getByText("14:03").classList).toContain("opacity-0");
  });

  it("marks an edited message after its text", () => {
    render(
      <ChatMessage sender={ben} time="14:05" dateTime="t" edited="edited">
        See you soon
      </ChatMessage>,
    );
    const edited = screen.getByText("edited");
    expect(edited.parentElement?.textContent).toBe("See you soonedited");
  });

  it("shows a deleted message, muted, in place of its content, with no edited mark, quote or poll", () => {
    render(
      <ChatMessage
        sender={ben}
        time="14:05"
        dateTime="t"
        edited="edited"
        deleted="Message deleted"
        quote={<MessageQuote author="Anna">Who takes Ola?</MessageQuote>}
        poll={<div role="group" aria-label="Poll" />}
      >
        Secret
      </ChatMessage>,
    );
    const shown = screen.getByText("Message deleted");
    expect(shown.classList).toContain("text-subtle-foreground");
    expect(screen.queryByText("Secret")).toBeNull();
    expect(screen.queryByText("edited")).toBeNull();
    expect(screen.queryByText("Who takes Ola?")).toBeNull();
    expect(screen.queryByRole("group", { name: "Poll" })).toBeNull();
  });

  it("puts the poll between its question, in semibold, and the reactions", () => {
    render(
      <ChatMessage
        sender={ben}
        time="14:05"
        dateTime="t"
        poll={<div role="group" aria-label="Poll" />}
        reactions={<div role="group" aria-label="Reactions" />}
      >
        Pizza or sushi?
      </ChatMessage>,
    );
    const question = screen.getByText("Pizza or sushi?");
    expect(question.classList).toContain("font-semibold");
    const poll = screen.getByRole("group", { name: "Poll" });
    const reactions = screen.getByRole("group", { name: "Reactions" });
    expect(question.compareDocumentPosition(poll) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(poll.compareDocumentPosition(reactions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("puts the quote above the text and the reactions under it", () => {
    render(
      <ChatMessage
        sender={ben}
        time="14:05"
        dateTime="t"
        quote={<MessageQuote author="Anna">Who takes Ola?</MessageQuote>}
        reactions={<div role="group" aria-label="Reactions" />}
      >
        I do
      </ChatMessage>,
    );
    const text = screen.getByText("I do");
    const quote = screen.getByText("Who takes Ola?");
    const reactions = screen.getByRole("group", { name: "Reactions" });
    expect(quote.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(text.compareDocumentPosition(reactions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the toolbar", () => {
    render(
      <ChatMessage
        sender={ben}
        time="14:05"
        dateTime="t"
        actions={<IconButton label="Message actions" icon={<Icon name="more-horizontal" />} />}
      >
        Hello
      </ChatMessage>,
    );
    expect(screen.getByRole("button", { name: "Message actions" })).toBeTruthy();
  });

  it("marks a pinned message by its time, and none otherwise", () => {
    const { rerender } = render(
      <ChatMessage sender={ben} time="14:05" dateTime="t" pinned="Pinned">
        Bins on Tuesday
      </ChatMessage>,
    );
    const pin = screen.getByText("Pinned");
    expect(pin.querySelector("svg")).not.toBeNull();
    expect(pin.previousElementSibling?.tagName).toBe("TIME");
    rerender(
      <ChatMessage sender={ben} time="14:05" dateTime="t">
        Bins on Tuesday
      </ChatMessage>,
    );
    expect(screen.queryByText("Pinned")).toBeNull();
  });

  it("tints a message that mentions the viewer, with a bar at its edge", () => {
    const { container } = render(
      <ChatMessage sender={ben} time="14:05" dateTime="t" mentionsViewer>
        Can you?
      </ChatMessage>,
    );
    const row = container.firstElementChild;
    expect(row?.classList).toContain("bg-brand-subtle");
    expect(row?.classList).toContain("before:bg-indicator");
  });

  it("rings a highlighted message, never in a member colour, and passes an id through", () => {
    const { container } = render(
      <ChatMessage id="msg_12" sender={ben} time="14:05" dateTime="t" highlighted>
        Found it
      </ChatMessage>,
    );
    const row = container.firstElementChild;
    expect(row?.id).toBe("msg_12");
    expect(row?.classList).toContain("ring-2");
    expect(row?.hasAttribute("data-highlighted")).toBe(true);
    expect(row?.className).not.toMatch(/member-/);
  });
});
