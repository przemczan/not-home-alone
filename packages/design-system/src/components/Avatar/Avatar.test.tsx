import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Avatar, initialsOf, paletteIndexOf } from "./Avatar.tsx";

describe("Avatar", () => {
  it("shows the initials and is an image named by the full name", () => {
    render(<Avatar name="Marta Kowalska" />);
    const avatar = screen.getByRole("img", { name: "Marta Kowalska" });
    expect(avatar.textContent).toBe("MK");
    expect(avatar.classList).toContain("size-8");
  });

  it("takes at most two initials", () => {
    expect(initialsOf("  jan maria  nowak ")).toBe("JM");
    expect(initialsOf("")).toBe("");
  });

  it.each(["xs", "sm"] as const)(
    "shows one initial at %s, where two 14px initials don't fit",
    (size) => {
      render(<Avatar name="Marta Kowalska" size={size} />);
      expect(screen.getByRole("img", { name: "Marta Kowalska" }).textContent).toBe("M");
    },
  );

  it("derives the same colour from the same name, from the token palette", () => {
    const { unmount } = render(<Avatar name="Jan Nowak" />);
    const first = screen.getByRole("img").className;
    unmount();
    render(<Avatar name="Jan Nowak" />);
    expect(screen.getByRole("img").className).toBe(first);
    expect(first).toMatch(/bg-(info|success|warning|brand|neutral|destructive)-subtle/);
    expect(paletteIndexOf("Jan Nowak")).toBe(paletteIndexOf("Jan Nowak"));
  });

  it("spreads different names over the palette", () => {
    const names = ["Ada", "Bob", "Cy", "Dee", "Eve", "Fay", "Gus", "Hal", "Ivy", "Jo"];
    expect(new Set(names.map(paletteIndexOf)).size).toBeGreaterThan(1);
  });

  it("shows the image instead of initials when given src", () => {
    render(<Avatar name="Jan Nowak" src="/avatars/jan.png" size="xl" />);
    const avatar = screen.getByRole("img", { name: "Jan Nowak" });
    expect(avatar.querySelector("img")?.getAttribute("src")).toBe("/avatars/jan.png");
    expect(avatar.textContent).toBe("");
    expect(avatar.classList).toContain("size-14");
  });

  it("shows the initials in the member colour's text tone on its tint, with a ring", () => {
    render(<Avatar name="Jan Nowak" color="teal" />);
    const avatar = screen.getByRole("img", { name: "Jan Nowak" });
    expect(avatar.classList).toContain("bg-(--nha-member-tint)");
    expect(avatar.classList).toContain("text-(--nha-member-text)");
    expect(avatar.classList).toContain("ring-(--nha-member-strong)");
    expect(avatar.style.getPropertyValue("--nha-member-strong")).toBe("var(--nha-member-teal)");
    expect(avatar.style.getPropertyValue("--nha-member-tint")).toBe(
      "var(--nha-member-teal-subtle)",
    );
    expect(avatar.style.getPropertyValue("--nha-member-text")).toBe(
      "var(--nha-member-teal-foreground)",
    );
    expect(avatar.className).not.toMatch(/bg-(info|success|warning|accent|danger)-subtle/);
  });

  it("mixes a custom colour's tint and text tone from it, by the theme's amounts", () => {
    render(<Avatar name="Jan Nowak" color="#3a7bd5" />);
    const avatar = screen.getByRole("img", { name: "Jan Nowak" });
    expect(avatar.classList).toContain("bg-(--nha-member-tint)");
    expect(avatar.style.getPropertyValue("--nha-member-strong")).toBe("#3a7bd5");
    expect(avatar.style.getPropertyValue("--nha-member-tint")).toBe(
      "color-mix(in srgb, #3a7bd5 var(--nha-member-custom-tint-amount), var(--nha-card))",
    );
    expect(avatar.style.getPropertyValue("--nha-member-text")).toBe(
      "color-mix(in srgb, #3a7bd5 40%, var(--nha-member-custom-ink))",
    );
  });

  it("rings a photo in the member colour's strong tone", () => {
    render(<Avatar name="Jan Nowak" src="/api/v1/files/jan" color="violet" />);
    const avatar = screen.getByRole("img", { name: "Jan Nowak" });
    expect(avatar.classList).toContain("ring-(--nha-member-strong)");
    expect(avatar.style.getPropertyValue("--nha-member-strong")).toBe("var(--nha-member-violet)");
    expect(avatar.classList).not.toContain("bg-(--nha-member-tint)");
  });

  it("has no ring without a member colour", () => {
    render(<Avatar name="Jan Nowak" />);
    expect(screen.getByRole("img").className).not.toMatch(/ring-/);
  });

  it("is decorative without a name", () => {
    const { container } = render(<Avatar size="xs" />);
    const avatar = container.firstElementChild;
    expect(avatar?.getAttribute("aria-hidden")).toBe("true");
    expect(avatar?.classList).toContain("size-5");
  });
});
