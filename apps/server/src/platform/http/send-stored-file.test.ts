import { describe, expect, it } from "vitest";
import { contentDisposition, contentType } from "./send-stored-file.ts";

describe("contentType", () => {
  it("keeps a bare type/subtype, in lower case", () => {
    expect(contentType("image/PNG")).toBe("image/png");
    expect(contentType("application/vnd.ms-excel")).toBe("application/vnd.ms-excel");
  });

  it.each(["", "png", "text/plain; charset=utf-8", "image/", "a/b/c", "text/ html"])(
    "sends %j as plain bytes",
    (mediaType) => {
      expect(contentType(mediaType)).toBe("application/octet-stream");
    },
  );
});

describe("contentDisposition", () => {
  it.each(["image/jpeg", "audio/mpeg", "video/mp4", "application/pdf"])(
    "shows %s inline",
    (mediaType) => {
      expect(contentDisposition("a.bin", mediaType)).toMatch(/^inline; /);
    },
  );

  it.each(["image/svg+xml", "text/html", "application/zip", "not a type"])(
    "downloads %s as an attachment",
    (mediaType) => {
      expect(contentDisposition("a.bin", mediaType)).toMatch(/^attachment; /);
    },
  );

  it.each(["image/jpeg", "audio/mpeg", "video/mp4", "application/pdf", "image/svg+xml"])(
    "downloads %s as an attachment when attachment is forced",
    (mediaType) => {
      expect(contentDisposition("a.bin", mediaType, "attachment")).toBe(
        `attachment; filename="a.bin"; filename*=UTF-8''a.bin`,
      );
    },
  );

  it("gives an ASCII name and the whole name as RFC 5987 filename*", () => {
    expect(contentDisposition("Zdjęcie (1).jpg", "image/jpeg")).toBe(
      `inline; filename="Zdj_cie (1).jpg"; filename*=UTF-8''Zdj%C4%99cie%20%281%29.jpg`,
    );
  });

  it("keeps quotes, backslashes and percent signs out of the quoted name", () => {
    expect(contentDisposition(`a"b\\c%d'.txt`, "text/plain")).toBe(
      `attachment; filename="a_b_c_d'.txt"; filename*=UTF-8''a%22b%5Cc%25d%27.txt`,
    );
  });
});
