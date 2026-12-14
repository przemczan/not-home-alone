import { describe, expect, it } from "vitest";
import { fileKindOf } from "./file-kind.ts";
import type { FileCopies } from "./message.ts";

const copies: FileCopies = { thumbnailId: "t", displayId: "d", width: 1600, height: 1200 };

describe("a file's kind", () => {
  it.each(["video/mp4", "video/webm", "video/quicktime", "VIDEO/MP4"])(
    "is video for %s, with a poster or without",
    (mediaType) => {
      expect(fileKindOf({ mediaType, copies: null })).toBe("video");
      expect(fileKindOf({ mediaType, copies })).toBe("video");
    },
  );

  it.each(["audio/mpeg", "audio/wav", "audio/ogg"])("is audio for %s", (mediaType) => {
    expect(fileKindOf({ mediaType, copies: null })).toBe("audio");
  });

  it.each(["image/jpeg", "image/png", "image/webp"])(
    "is an image for %s with the copies the server made",
    (mediaType) => {
      expect(fileKindOf({ mediaType, copies })).toBe("image");
    },
  );

  it.each(["image/png", "image/jpeg", "image/heic"])(
    "is a file for an image the server made no copies of: %s",
    (mediaType) => {
      expect(fileKindOf({ mediaType, copies: null })).toBe("file");
    },
  );

  it.each(["image/svg+xml", "text/html", "application/xhtml+xml", "application/pdf"])(
    "is a file for a type that could run or open as a page: %s",
    (mediaType) => {
      expect(fileKindOf({ mediaType, copies: null })).toBe("file");
    },
  );

  it.each([
    "",
    "video",
    "video/",
    "audio/",
    "video/mp4/x",
    "not a type",
    "application/octet-stream",
  ])("is a file for a malformed or unknown type: %j", (mediaType) => {
    expect(fileKindOf({ mediaType, copies: null })).toBe("file");
  });
});
