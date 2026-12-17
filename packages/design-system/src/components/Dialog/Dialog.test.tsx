import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Dialog, type DialogProps } from "./Dialog.tsx";

function Harness({ onClose, ...props }: Partial<DialogProps>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Sign out
      </button>
      <Dialog
        {...props}
        open={open}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
        title="Sign out this session?"
        description="The device has to sign in again."
        actions={
          <>
            <button type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button">Sign out session</button>
          </>
        }
      />
    </>
  );
}

function WithInitialFocus() {
  const field = useRef<HTMLInputElement>(null);
  return (
    <Dialog open title="Confirm it's you" onClose={() => undefined} initialFocus={field}>
      <button type="button">Show password</button>
      <input aria-label="Password" ref={field} />
    </Dialog>
  );
}

const named = (name: string) => screen.getByRole("dialog", { name });
/** Radix's overlay: the element before the centring wrapper, in the portal. */
const overlay = () => {
  const element = document.body.querySelector(".bg-overlay");
  if (element === null) throw new Error("No overlay");
  return element;
};

describe("Dialog", () => {
  it("opens portalled into the body, named and described by its title and description", async () => {
    const { container } = render(<Harness />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Sign out this session?")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    const dialog = named("Sign out this session?");
    expect(container.contains(dialog)).toBe(false);
    expect(document.body.contains(dialog)).toBe(true);
    expect(dialog.getAttribute("aria-describedby")).toBe(
      screen.getByText("The device has to sign in again.").id,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Sign out this session?" })).toBeTruthy();
  });

  it("has no aria-describedby without a description", () => {
    render(<Dialog open title="Rename" onClose={() => undefined} />);
    expect(named("Rename").hasAttribute("aria-describedby")).toBe(false);
  });

  it("focuses the first focusable element when it opens", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
  });

  it("focuses initialFocus when it opens", () => {
    render(<WithInitialFocus />);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Password" }));
  });

  it("gives focus back to the opener when it closes", async () => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Sign out" });
    await userEvent.click(opener);
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(opener);
  });

  it("asks the caller to close on Escape", async () => {
    const onClose = vi.fn<() => void>();
    render(<Harness onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("blurs the page behind its overlay by the overlay-blur token", () => {
    render(<Dialog open title="Blur" onClose={() => undefined} />);
    expect(overlay().classList).toContain("backdrop-blur-overlay");
  });

  it("stays open on Escape until the caller closes it", async () => {
    render(<Dialog open title="Stay" onClose={() => undefined} />);
    await userEvent.keyboard("{Escape}");
    expect(named("Stay")).toBeTruthy();
  });

  it("asks the caller to close from the close button and the overlay, once each", async () => {
    const onClose = vi.fn<() => void>();
    render(<Harness onClose={onClose} />);
    const opener = screen.getByRole("button", { name: "Sign out" });
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(opener);
    await userEvent.click(overlay());
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("doesn't close on a click inside the panel", async () => {
    const onClose = vi.fn<() => void>();
    render(<Harness onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await userEvent.click(screen.getByText("The device has to sign in again."));
    expect(onClose).not.toHaveBeenCalled();
    expect(named("Sign out this session?")).toBeTruthy();
  });

  it("closes without calling onClose when the caller sets open to false", async () => {
    const onClose = vi.fn<() => void>();
    render(<Harness onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("leaves the dialog it is opened over open when it closes or takes Escape", async () => {
    const outerClose = vi.fn<() => void>();
    function Nested() {
      const [inner, setInner] = useState(false);
      return (
        <Dialog open title="Outer" onClose={outerClose}>
          <button type="button" onClick={() => setInner(true)}>
            Open inner
          </button>
          <Dialog open={inner} title="Inner" onClose={() => setInner(false)} />
        </Dialog>
      );
    }
    render(<Nested />);
    await userEvent.click(screen.getByRole("button", { name: "Open inner" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Inner" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Open inner" }));
    await userEvent.click(within(named("Inner")).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Inner" })).toBeNull();
    expect(named("Outer")).toBeTruthy();
    expect(outerClose).not.toHaveBeenCalled();
  });

  it("has no close button without onClose, and a warning glyph for danger", () => {
    render(<Dialog open title="Delete 3 files?" tone="danger" />);
    const dialog = named("Delete 3 files?");
    expect(within(dialog).queryByRole("button", { name: "Close" })).toBeNull();
    expect(dialog.querySelector(".bg-destructive-subtle svg")).not.toBeNull();
  });

  it("has no warning glyph without a tone", () => {
    render(<Dialog open title="Rename" />);
    expect(named("Rename").querySelector(".bg-destructive-subtle")).toBeNull();
  });

  it("sets its width only through a custom property", () => {
    render(<Dialog open title="Wide" width={640} />);
    const dialog = named("Wide");
    expect(dialog.style.getPropertyValue("--nha-dialog-w")).toBe("640px");
    expect(dialog.classList).toContain("w-(--nha-dialog-w)");
    expect(dialog.classList).toContain("rounded-xl");
  });

  it("renders inline as a named section without a modal", () => {
    const { container } = render(
      <Dialog inline title="Preview" description="As it shows">
        Body
      </Dialog>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    const region = screen.getByRole("region", { name: "Preview" });
    expect(container.contains(region)).toBe(true);
    expect(region.textContent).toContain("Body");
    expect(region.getAttribute("aria-describedby")).toBe(screen.getByText("As it shows").id);
  });
});
