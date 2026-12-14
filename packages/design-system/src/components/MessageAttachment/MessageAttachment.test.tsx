import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MessageAttachment } from "./MessageAttachment.tsx";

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

  it("shows an image as a chip too, never inline", () => {
    const { container } = render(
      <MessageAttachment
        name="cat.jpg"
        url={url}
        size={2_000_000}
        mediaType="image/jpeg"
        kind="image"
      />,
    );
    expect(screen.getByRole("link", { name: "cat.jpg" }).getAttribute("download")).toBe("cat.jpg");
    expect(container.querySelector("img")).toBeNull();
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
        labels={{ download: "Pobierz", cantPlay: "Nie można odtworzyć." }}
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
