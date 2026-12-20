import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AvatarStack } from "./AvatarStack.tsx";

const six = ["Ola", "Jan", "Ada", "Ben", "Cleo", "Dan"].map((name) => ({ id: name, name }));

describe("AvatarStack", () => {
  it("is one image named by its label, its avatars hidden from screen readers", () => {
    render(
      <AvatarStack
        label="Seen by Ola, Jan"
        members={[
          { id: "1", name: "Ola", color: "teal" },
          { id: "2", name: "Jan", src: "/avatars/jan.png" },
        ]}
      />,
    );
    const stack = screen.getByRole("img", { name: "Seen by Ola, Jan" });
    expect(screen.getAllByRole("img")).toEqual([stack]);
    expect(stack.textContent).toBe("O");
    expect(stack.querySelector("img")?.getAttribute("src")).toBe("/avatars/jan.png");
    expect(
      stack.querySelector<HTMLElement>("[style]")?.style.getPropertyValue("--nha-member-tint"),
    ).toBe("var(--nha-member-teal-subtle)");
  });

  it("shows small avatars, each after the first overlapping the one before", () => {
    render(<AvatarStack label="Seen by Ola, Jan" members={six.slice(0, 2)} />);
    const [first, second] = Array.from(screen.getByRole("img").children);
    expect(first?.classList).not.toContain("-ml-1.5");
    expect(second?.classList).toContain("-ml-1.5");
    expect(first?.firstElementChild?.classList).toContain("size-6");
  });

  it("shows at most 4, then +N for the rest", () => {
    render(<AvatarStack label="Seen by everyone" members={six} />);
    const stack = screen.getByRole("img", { name: "Seen by everyone" });
    expect(stack.children).toHaveLength(5);
    expect(stack.lastElementChild?.textContent).toBe("+2");
  });

  it("takes another most", () => {
    render(<AvatarStack label="Seen by everyone" members={six} max={2} />);
    expect(screen.getByRole("img").lastElementChild?.textContent).toBe("+4");
  });

  it("has no +N when all fit", () => {
    render(<AvatarStack label="Seen by everyone" members={six.slice(0, 4)} />);
    expect(screen.getByRole("img").textContent).toBe("OJAB");
  });

  it("renders nothing for nobody", () => {
    const { container } = render(<AvatarStack label="Seen by nobody" members={[]} />);
    expect(container.childElementCount).toBe(0);
  });
});
