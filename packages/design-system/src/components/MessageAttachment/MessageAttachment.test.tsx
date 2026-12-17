import { fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { englishMessageAttachmentLabels, MessageAttachment } from "./MessageAttachment.tsx";

const url = "/api/v1/chat/files/8d2f3e4a-5b6c-4d7e-9f8a-0b1c2d3e4f5a";

/** The text of the elements an element's `aria-describedby` names. */
function descriptionOf(element: HTMLElement): string {
  return (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
}

describe("MessageAttachment", () => {
  it("shows a file as a chip that downloads it by its name, with its type's icon and size", () => {
    render(
      <MessageAttachment
        name="report.pdf"
        url={url}
        size={84_000}
        mediaType="application/pdf"
        kind="file"
      />,
    );
    const link = screen.getByRole("link", { name: "report.pdf" });
    expect(link.getAttribute("href")).toBe(url);
    expect(link.getAttribute("download")).toBe("report.pdf");
    expect(descriptionOf(link)).toBe("84 KB");
    // The type's icon and the download mark.
    expect(link.querySelectorAll("svg")).toHaveLength(2);
    expect(link.querySelector(".lucide-file-text")).not.toBeNull();
  });

  it("truncates a long name in the middle, keeping its end whole", () => {
    const name = "family-holiday-plans-for-the-whole-summer.docx";
    render(<MessageAttachment name={name} url={url} size={1000} kind="file" />);
    const link = screen.getByRole("link", { name });
    expect(link.getAttribute("title")).toBe(name);
    expect(screen.getByText("mer.docx").classList).toContain("flex-none");
    expect(screen.getByText(name.slice(0, -8)).classList).toContain("truncate");
  });

  it("shows an image with a thumbnail inline, as a button that opens it", async () => {
    const onOpen = vi.fn<() => void>();
    const { container } = render(
      <MessageAttachment
        name="cat.jpg"
        url={url}
        size={2_000_000}
        mediaType="image/jpeg"
        kind="image"
        thumbnailUrl="/thumb.webp"
        width={4000}
        height={3000}
        onOpen={onOpen}
        labels={{ ...englishMessageAttachmentLabels, openImage: (name) => `Otwórz ${name}` }}
      />,
    );
    const image = container.querySelector("img");
    if (image === null) throw new Error("Expected an image.");
    expect(image.getAttribute("src")).toBe("/thumb.webp");
    expect(image.getAttribute("alt")).toBe("cat.jpg");
    expect(image.getAttribute("width")).toBe("4000");
    expect(image.getAttribute("height")).toBe("3000");
    expect(image.getAttribute("loading")).toBe("lazy");
    expect(screen.queryByRole("link")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Otwórz cat.jpg" }));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it.each([
    // A landscape photo: 320px tall at its shape, 4/3 of that wide.
    [4000, 3000, "426.6666666666667px"],
    // A portrait one: much narrower than the bubble, so it is no wide dark box.
    [3000, 4000, "240px"],
    // A panorama: wider than any bubble, which shrinks it whole (max-w-full).
    [8000, 1000, "2560px"],
    // A small image keeps its own width.
    [200, 100, "200px"],
  ])("sizes a %ix%i image's box by its shape, at most 320px tall", (width, height, boxWidth) => {
    const { container } = render(
      <MessageAttachment
        name="cat.jpg"
        url={url}
        size={2_000_000}
        kind="image"
        thumbnailUrl="/thumb.webp"
        width={width}
        height={height}
        onOpen={() => undefined}
      />,
    );
    const image = container.querySelector("img");
    if (image === null) throw new Error("Expected an image.");
    expect(image.style.getPropertyValue("--nha-image-w")).toBe(boxWidth);
    expect(image.style.getPropertyValue("--nha-image-ratio")).toBe(
      `${String(width)} / ${String(height)}`,
    );
    expect(image.classList).toContain("w-(--nha-image-w)");
    expect(image.classList).toContain("aspect-(--nha-image-ratio)");
    expect(image.classList).toContain("max-w-full");
    expect(image.classList).not.toContain("object-contain");
  });

  it("caps an image of unknown size at 320px tall instead", () => {
    const { container } = render(
      <MessageAttachment
        name="cat.jpg"
        url={url}
        size={2_000_000}
        kind="image"
        thumbnailUrl="/thumb.webp"
        onOpen={() => undefined}
      />,
    );
    const image = container.querySelector("img");
    if (image === null) throw new Error("Expected an image.");
    expect(image.hasAttribute("style")).toBe(false);
    expect(image.classList).toContain("max-h-80");
    expect(image.classList).toContain("max-w-full");
  });

  it("shows an image without a thumbnail as a chip", () => {
    const { container } = render(
      <MessageAttachment
        name="cat.jpg"
        url={url}
        size={2_000_000}
        mediaType="image/jpeg"
        kind="image"
        thumbnailUrl={null}
        onOpen={() => undefined}
      />,
    );
    expect(screen.getByRole("link", { name: "cat.jpg" }).getAttribute("download")).toBe("cat.jpg");
    expect(container.querySelector("img")).toBeNull();
  });

  it("uses a video's display copy as its poster", () => {
    const { container } = render(
      <MessageAttachment
        name="clip.mp4"
        url={url}
        size={5_000_000}
        mediaType="video/mp4"
        kind="video"
        thumbnailUrl="/thumb.webp"
        displayUrl="/display.webp"
      />,
    );
    expect(container.querySelector("video")?.getAttribute("poster")).toBe("/display.webp");
  });

  it("plays a video in the page, no wider than the bubble, with a Download link", () => {
    const { container } = render(
      <MessageAttachment
        name="clip.mp4"
        url={url}
        size={5_000_000}
        mediaType="video/mp4"
        kind="video"
      />,
    );
    const video = container.querySelector("video");
    if (video === null) throw new Error("Expected a video.");
    expect(video.getAttribute("src")).toBe(url);
    expect(video.hasAttribute("controls")).toBe(true);
    expect(video.getAttribute("preload")).toBe("metadata");
    expect(video.hasAttribute("playsinline")).toBe(true);
    expect(video.classList).toContain("max-w-full");
    const download = screen.getByRole("link", { name: "Download" });
    expect(download.getAttribute("href")).toBe(url);
    expect(download.getAttribute("download")).toBe("clip.mp4");
  });

  it("plays audio in a player, with a Download link", () => {
    const { container } = render(
      <MessageAttachment
        name="song.mp3"
        url={url}
        size={3_000_000}
        mediaType="audio/mpeg"
        kind="audio"
        labels={{
          ...englishMessageAttachmentLabels,
          download: "Pobierz",
          cantPlay: "Nie można odtworzyć.",
        }}
      />,
    );
    const audio = container.querySelector("audio");
    if (audio === null) throw new Error("Expected an audio player.");
    expect(audio.hasAttribute("controls")).toBe(true);
    expect(audio.getAttribute("preload")).toBe("metadata");
    expect(screen.getByRole("link", { name: "Pobierz" }).getAttribute("download")).toBe("song.mp3");
  });

  it.each(["video", "audio"] as const)(
    "falls back to a chip saying so when the %s can't play",
    (kind) => {
      const { container } = render(
        <MessageAttachment name="odd.mkv" url={url} size={1000} kind={kind} />,
      );
      const player = container.querySelector(kind);
      if (player === null) throw new Error("Expected a player.");
      fireEvent.error(player);

      expect(container.querySelector(kind)).toBeNull();
      const link = screen.getByRole("link", { name: "odd.mkv" });
      expect(link.getAttribute("download")).toBe("odd.mkv");
      expect(descriptionOf(link)).toBe("1 KB This file can't play here. Download it instead.");
    },
  );
});
