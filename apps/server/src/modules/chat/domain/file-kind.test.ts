import { describe, expect, it } from "vitest";
import { fileKindOf } from "./file-kind.ts";

describe("a file's kind", () => {
  it.each(["video/mp4", "video/webm", "video/quicktime", "VIDEO/MP4"])(
    "is video for %s",
    (type) => {
      expect(fileKindOf(type)).toBe("video");
    },
  );

  it.each(["audio/mpeg", "audio/wav", "audio/ogg"])("is audio for %s", (type) => {
    expect(fileKindOf(type)).toBe("audio");
  });

  it.each(["image/png", "image/jpeg", "image/heic"])(
    "is a file for an image until images have copies: %s",
    (type) => {
      expect(fileKindOf(type)).toBe("file");
    },
  );

  it.each(["image/svg+xml", "text/html", "application/xhtml+xml", "application/pdf"])(
    "is a file for a type that could run or open as a page: %s",
    (type) => {
      expect(fileKindOf(type)).toBe("file");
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
  ])("is a file for a malformed or unknown type: %j", (type) => {
    expect(fileKindOf(type)).toBe("file");
  });
});
