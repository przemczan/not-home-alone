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

function Album() {
  const [index, setIndex] = useState(0);
  return (
    <ImageViewer
      open
      name={`page-${index + 1}.jpg`}
      src={`/files/${index + 1}/display`}
      originalUrl={`/files/${index + 1}`}
      onClose={() => undefined}
      navigation={{
        onPrevious: index > 0 ? () => setIndex(index - 1) : undefined,
        onNext: index < 2 ? () => setIndex(index + 1) : undefined,
        previousLabel: "Previous",
        nextLabel: "Next",
        position: `${index + 1} of 3`,
      }}
    />
  );
}

describe("ImageViewer", () => {
  it("opens as a modal named by the file, showing the display copy", async () => {
    render(<Harness />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("dialog", { name: "cat.jpg" })).toBeTruthy();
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
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes on Escape", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("moves among pictures by button and arrow key, previous disabled on the first", async () => {
    render(<Album />);
    const previous = screen.getByRole("button", { name: "Previous" });
    expect(previous.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("2 of 3")).toBeTruthy();
    expect(previous.getAttribute("aria-disabled")).toBeNull();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("img", { name: "page-3.jpg" })).toBeTruthy();
  });
});
