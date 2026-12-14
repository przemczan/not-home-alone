import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  checkToolVersion,
  decodeHeicArguments,
  locationTags,
  mediaFixtures,
  permissions,
  streamTypes,
  stripArguments,
  videoSize,
} from "./media-check.ts";

const ffmpegSource = new URL("../../apps/server/src/platform/media/ffmpeg.ts", import.meta.url);
const fixtures = new URL("../../apps/server/test-fixtures/media/", import.meta.url);

/** ffprobe's JSON with these format tags and streams. */
function probeJson(formatTags: Record<string, string>, streams: readonly object[] = []): string {
  return JSON.stringify({ format: { format_name: "mov", tags: formatTags }, streams });
}

describe("checkToolVersion", () => {
  it("passes the tool's banner", () => {
    expect(() => {
      checkToolVersion("ffprobe", "ffprobe version 9.1 Copyright (c) 2007-2026\nbuilt with gcc");
    }).not.toThrow();
  });

  it("refuses another tool's banner or an error", () => {
    expect(() => {
      checkToolVersion("ffprobe", "ffmpeg version 9.1");
    }).toThrow('ffprobe -version printed "ffmpeg version 9.1"');
    expect(() => {
      checkToolVersion("ffmpeg", "");
    }).toThrow("ffmpeg -version");
  });
});

describe("locationTags", () => {
  it.each([
    ["an MP4's loci", { location: "+52.2297+021.0122/" }],
    ["a MOV's Keys", { "com.apple.quicktime.location.ISO6709": "+52.2297+021.0122+100.000/" }],
    ["a language-tagged one", { "location-eng": "+52.2297+021.0122/" }],
    ["a Matroska tag", { LOCATION: "+52.2297+021.0122/" }],
  ])("finds %s in the format's tags", (_, tags) => {
    expect(locationTags(probeJson({ major_brand: "isom", ...tags }))).toEqual(Object.keys(tags));
  });

  it("finds one in a stream's tags", () => {
    const json = probeJson({}, [{ codec_type: "video", tags: { location: "+52.2297+021.0122/" } }]);
    expect(locationTags(json)).toEqual(["location"]);
  });

  it("finds none in a stripped file, or one without tags", () => {
    expect(locationTags(probeJson({ major_brand: "isom", encoder: "Lavf" }))).toEqual([]);
    expect(
      locationTags(JSON.stringify({ format: {}, streams: [{ codec_type: "video" }] })),
    ).toEqual([]);
  });
});

describe("streamTypes and videoSize", () => {
  const json = probeJson({}, [
    { codec_type: "audio" },
    { codec_type: "video", width: 240, height: 320 },
  ]);

  it("reads each stream's type", () => {
    expect(streamTypes(json)).toEqual(["audio", "video"]);
  });

  it("reads the video stream's size", () => {
    expect(videoSize(json)).toBe("240x320");
    expect(videoSize(probeJson({}, [{ codec_type: "audio" }]))).toBeUndefined();
  });
});

describe("the server's arguments", () => {
  it("strips with ffmpeg.ts's arguments, the container last", async () => {
    const source = await readFile(ffmpegSource, "utf8");
    const args = stripArguments("in.mp4", "out.mp4", "mp4");
    for (const option of args.filter((arg) => arg.startsWith("-") && arg !== "-1")) {
      expect(source).toContain(`"${option}"`);
    }
    expect(args.slice(-3)).toEqual(["-f", "mp4", "out.mp4"]);
    expect(args.slice(args.indexOf("-i"), args.indexOf("-i") + 2)).toEqual(["-i", "in.mp4"]);
  });

  it("decodes a HEIC to a PNG with one thread", () => {
    const args = decodeHeicArguments("in.heic", "out.png");
    expect(args.join(" ")).toBe(
      "-nostdin -v error -threads 1 -i in.heic -frames:v 1 -filter_threads 1 -threads 1 " +
        "-c:v png -compression_level 1 -f image2 out.png",
    );
  });
});

describe("mediaFixtures", () => {
  it.each(Object.values(mediaFixtures))("names %s, which is committed", async (name) => {
    expect((await readFile(new URL(name, fixtures))).length).toBeGreaterThan(0);
  });
});

describe("permissions", () => {
  it.each([
    [0o755, "rwxr-xr-x"],
    [0o644, "rw-r--r--"],
    [0o400, "r--------"],
  ])("lists %o as %s", (mode, listed) => {
    expect(permissions(mode)).toBe(listed);
  });
});
