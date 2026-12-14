import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownView } from "./MarkdownView.tsx";

describe("MarkdownView", () => {
  it("renders Markdown as formatted text", () => {
    render(
      <MarkdownView
        value={"## Plan\n\nBuy **milk** and *bread*\n\n- one\n- two\n\n> soon\n\n[Home](/home)"}
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Plan" })).toBeTruthy();
    expect(screen.getByText("milk").tagName).toBe("STRONG");
    expect(screen.getByText("bread").tagName).toBe("EM");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("soon").closest("blockquote")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/home");
  });

  it("renders no element from raw HTML or a script", () => {
    const { container } = render(
      <MarkdownView
        value={
          'Hi <script>alert(1)</script> <img src=x onerror="alert(1)"> <iframe src="/x"></iframe>\n\n<div onclick="alert(1)">block</div>'
        }
      />,
    );
    expect(container.querySelector("script, img, iframe, div[onclick], [onerror]")).toBeNull();
  });

  it("gives a javascript: link no address", () => {
    render(<MarkdownView value="[click](javascript:alert(1))" />);
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
  });

  it("can't be edited", () => {
    const { container } = render(<MarkdownView value="Hello" />);
    expect(container.querySelector('[contenteditable="true"]')).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("follows a new value", () => {
    const { rerender } = render(<MarkdownView value="First" />);
    rerender(<MarkdownView value="**Second**" />);
    expect(screen.getByText("Second").tagName).toBe("STRONG");
  });
});
