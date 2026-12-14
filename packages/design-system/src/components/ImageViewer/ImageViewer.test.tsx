import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { ImageViewer } from "./ImageViewer.tsx";

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <ImageViewer
        open={open}
        name="cat.jpg"
        src="/files/1/display"
        originalUrl="/files/1"
        onClose={() => setOpen(false)}
        labels={{ downloadOriginal: "Pobierz oryginał", close: "Zamknij" }}
      />
    </>
  );
}

const dialog = () => screen.getByRole<HTMLDialogElement>("dialog", { hidden: true });

describe("ImageViewer", () => {
  it("opens as a modal named by the file, showing the display copy", async () => {
    render(<Harness />);
    expect(dialog().open).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(dialog().open).toBe(true);
    expect(screen.getByRole("dialog", { name: "cat.jpg" })).toBe(dialog());
    const image = screen.getByRole("img", { name: "cat.jpg" });
    expect(image.getAttribute("src")).toBe("/files/1/display");
  });

  it("links the original for download by its name", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const link = screen.getByRole("link", { name: "Pobierz oryginał" });
    expect(link.getAttribute("href")).toBe("/files/1");
    expect(link.getAttribute("download")).toBe("cat.jpg");
  });

  it("closes with the close button", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.click(screen.getByRole("button", { name: "Zamknij" }));
    expect(dialog().open).toBe(false);
  });

  it("closes on Escape", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.keyboard("{Escape}");
    expect(dialog().open).toBe(false);
  });
});
