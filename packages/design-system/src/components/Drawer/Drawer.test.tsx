import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Drawer } from "./Drawer.tsx";

function Harness({ onClose }: { readonly onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Details
      </button>
      <Drawer
        open={open}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
        title="Session signed out"
        description="20 Oct, 14:02 UTC"
        footer={<button type="button">Copy JSON</button>}
      >
        Fields
      </Drawer>
    </>
  );
}

function WithInitialFocus() {
  const field = useRef<HTMLInputElement>(null);
  return (
    <Drawer title="Rename" onClose={() => undefined} initialFocus={field}>
      <input aria-label="Name" ref={field} />
    </Drawer>
  );
}

/** A sheet whose Edit closes it and opens a field in its place, as a chat message's actions do. */
function WithActionThatMovesFocus() {
  const [shown, setShown] = useState<"none" | "sheet" | "edit">("none");
  return (
    <>
      <button type="button" onClick={() => setShown("sheet")}>
        Actions
      </button>
      {shown === "edit" ? <textarea aria-label="Message" autoFocus /> : null}
      {shown === "sheet" ? (
        <Drawer placement="bottom" title="Message actions" onClose={() => setShown("none")}>
          <button type="button" onClick={() => setShown("edit")}>
            Edit
          </button>
        </Drawer>
      ) : null}
    </>
  );
}

const named = (name: string) => screen.getByRole("dialog", { name });

/** A matchMedia stand-in that matches every `min-width` query (wide) or none (a phone). */
function stubMatchMedia(wide: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) =>
    Object.assign(new EventTarget(), {
      matches: wide && query.includes("min-width"),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
    }),
  );
}

describe("Drawer", () => {
  // Vaul reads `(display-mode: standalone)` as it opens; jsdom has no matchMedia.
  beforeEach(() => stubMatchMedia(true));
  afterEach(() => vi.unstubAllGlobals());

  it("opens portalled into the body, named and described, with body and footer", async () => {
    const { container } = render(<Harness />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Fields")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Details" }));
    const drawer = named("Session signed out");
    expect(container.contains(drawer)).toBe(false);
    expect(drawer.getAttribute("aria-describedby")).toBe(screen.getByText("20 Oct, 14:02 UTC").id);
    expect(screen.getByText("Fields")).toBeTruthy();
    expect(screen.getByText("Copy JSON").closest("footer")).not.toBeNull();
  });

  it("blurs the page behind its overlay by the overlay-blur token", () => {
    render(<Drawer title="History" onClose={() => undefined} />);
    expect(document.body.querySelector("[data-vaul-overlay]")?.classList).toContain(
      "backdrop-blur-overlay",
    );
  });

  it("has no aria-describedby without a description", () => {
    render(<Drawer title="History" onClose={() => undefined} />);
    expect(named("History").hasAttribute("aria-describedby")).toBe(false);
  });

  it("asks the caller to close on Escape, the close button and the overlay", async () => {
    const onClose = vi.fn<() => void>();
    render(<Harness onClose={onClose} />);
    const opener = screen.getByRole("button", { name: "Details" });
    await userEvent.click(opener);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(opener);
    const overlay = document.body.querySelector("[data-vaul-overlay]");
    if (overlay === null) throw new Error("No overlay");
    await userEvent.click(overlay);
    expect(onClose).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("takes focus as it opens and gives it back to the opener when it closes", async () => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Details" });
    await userEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
    await userEvent.keyboard("{Escape}");
    expect(document.activeElement).toBe(opener);
  });

  it("leaves focus where an action moved it as it closed", async () => {
    render(<WithActionThatMovesFocus />);
    await userEvent.click(screen.getByRole("button", { name: "Actions" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Message" }));
  });

  it("focuses initialFocus when it opens", () => {
    render(<WithInitialFocus />);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Name" }));
  });

  it("stays open on Escape until the caller closes it", async () => {
    render(<Drawer title="Stay" onClose={() => undefined} />);
    await userEvent.keyboard("{Escape}");
    expect(named("Stay")).toBeTruthy();
  });

  it("names its close button in the screen's language, and has none without onClose", () => {
    const { unmount } = render(
      <Drawer title="Historia" closeLabel="Zamknij" onClose={() => undefined} />,
    );
    expect(screen.getByRole("button", { name: "Zamknij" })).toBeTruthy();
    unmount();
    render(<Drawer title="Historia" />);
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("opens as a side sheet from the right from md, its width through a custom property", () => {
    render(<Drawer title="Wide" width={560} />);
    const sheet = named("Wide");
    expect(sheet.style.getPropertyValue("--nha-drawer-w")).toBe("560px");
    expect(sheet.classList).toContain("right-0");
    expect(sheet.classList).toContain("w-(--nha-drawer-w)");
  });

  it("is a bottom sheet with a handle on a phone", () => {
    stubMatchMedia(false);
    render(
      <Drawer title="Phone" onClose={() => {}}>
        Tasks
      </Drawer>,
    );
    const sheet = named("Phone");
    expect(sheet.classList).toContain("bottom-0");
    expect(sheet.querySelector("[data-vaul-handle]")).not.toBeNull();
  });

  it("has no handle when nothing may close it", () => {
    stubMatchMedia(false);
    render(<Drawer title="Phone">Tasks</Drawer>);
    expect(named("Phone").querySelector("[data-vaul-handle]")).toBeNull();
  });

  it("opens as a full-width bottom sheet with rounded top corners above the safe area", () => {
    render(
      <Drawer placement="bottom" title="More" width={560}>
        Tasks
      </Drawer>,
    );
    const sheet = named("More");
    expect(sheet.classList).toContain("bottom-0");
    expect(sheet.classList).toContain("w-full");
    expect(sheet.classList).toContain("rounded-t-xl");
    expect(sheet.classList).toContain("pb-safe");
    expect(sheet.classList).not.toContain("w-(--nha-drawer-w)");
  });

  it("renders inline as a named aside", () => {
    render(
      <Drawer inline title="Preview">
        Body
      </Drawer>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("complementary", { name: "Preview" }).textContent).toContain("Body");
  });
});
