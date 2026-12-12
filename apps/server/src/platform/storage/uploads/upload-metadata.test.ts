import { describe, expect, it } from "vitest";
import { InvalidUploadMetadataError, parseUploadMetadata } from "./upload-metadata.ts";

function base64(value: string): string {
  return Buffer.from(value, "utf8").toString("base64");
}

describe("parseUploadMetadata", () => {
  it("reads filename and filetype, ignoring other keys", () => {
    const header = `filename ${base64("paragon.pdf")},filetype ${base64("application/pdf")},relativePath,size ${base64("12")}`;

    expect(parseUploadMetadata(header)).toEqual({
      fileName: "paragon.pdf",
      mediaType: "application/pdf",
    });
  });

  it("takes name and type when filename and filetype are missing", () => {
    expect(
      parseUploadMetadata(`name ${base64("zdjęcie.jpg")}, type ${base64("image/jpeg")}`),
    ).toEqual({
      fileName: "zdjęcie.jpg",
      mediaType: "image/jpeg",
    });
  });

  it("defaults to `file` of application/octet-stream", () => {
    const defaults = { fileName: "file", mediaType: "application/octet-stream" };
    expect(parseUploadMetadata(undefined)).toEqual(defaults);
    expect(parseUploadMetadata("")).toEqual(defaults);
    expect(parseUploadMetadata(`filename ${base64("..")}`)).toEqual(defaults);
  });

  it("reduces the file name to a base name of at most 255 characters", () => {
    expect(parseUploadMetadata(`filename ${base64("../../etc/passwd")}`).fileName).toBe("passwd");
    expect(parseUploadMetadata(`filename ${base64("C:\\Users\\a\\b.txt")}`).fileName).toBe("b.txt");
    expect(parseUploadMetadata(`filename ${base64("a\u0000b\nc.txt")}`).fileName).toBe("abc.txt");
    const long = parseUploadMetadata(`filename ${base64("ż".repeat(300))}`).fileName;
    expect(Array.from(long)).toHaveLength(255);
  });

  it("keeps a media type with parameters and drops one that isn't a media type", () => {
    expect(parseUploadMetadata(`filetype ${base64("text/plain; charset=utf-8")}`).mediaType).toBe(
      "text/plain; charset=utf-8",
    );
    expect(parseUploadMetadata(`filetype ${base64("not a type")}`).mediaType).toBe(
      "application/octet-stream",
    );
  });

  it.each([
    ["a value that isn't base64", "filename not*base64"],
    ["base64 without its padding", "filename YWJjZA"],
    ["a key twice", `filename ${base64("a")},filename ${base64("b")}`],
    ["a pair with more than two parts", `filename ${base64("a")} extra`],
    ["an empty pair", `filename ${base64("a")},,`],
  ])("refuses %s", (_case, header) => {
    expect(() => parseUploadMetadata(header)).toThrow(InvalidUploadMetadataError);
  });
});
