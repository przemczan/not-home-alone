import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mediaFixtures, recordingLogger, testFfmpegDir, WARN } from "../../test-support/media.ts";
import { silentLogger } from "../../test-support/test-app.ts";
import { Ffmpeg, FfmpegFailed, videoContainerOf, type ProbedMedia } from "./ffmpeg.ts";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "nothomealone-ffmpeg-"));
});
afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

describe("finding ffmpeg", () => {
  it("finds the run environment's ffmpeg and ffprobe without a word", async () => {
    const { logger, lines } = recordingLogger();
    const ffmpeg = await Ffmpeg.find({ folder: testFfmpegDir(), logger });
    expect(ffmpeg.isAvailable()).toBe(true);
    expect(lines).toEqual([]);
  });

  it("warns once, naming the folder, when they aren't there", async () => {
    const { logger, lines } = recordingLogger();
    const ffmpeg = await Ffmpeg.find({ folder, logger });
    expect(ffmpeg.isAvailable()).toBe(false);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: WARN, folder });
  });

  it("isn't available when the files can't be run", async () => {
    await writeFile(join(folder, "ffmpeg"), "");
    await writeFile(join(folder, "ffprobe"), "");
    const ffmpeg = await Ffmpeg.find({ folder, logger: silentLogger });
    expect(ffmpeg.isAvailable()).toBe(false);
  });
});

describe("running ffmpeg", () => {
  it("probes a video's container, brand, duration and streams", async () => {
    const ffmpeg = await Ffmpeg.find({ folder: testFfmpegDir(), logger: silentLogger });
    const probed = await ffmpeg.probe(join(mediaFixtures, "video-hevc-rotated.mov"));
    expect(probed).toMatchObject({ formatName: "mov,mp4,m4a,3gp,3g2,mj2", majorBrand: "qt  " });
    expect(probed.durationSeconds).toBeCloseTo(2, 0);
    expect(probed.streams).toEqual([
      { codecType: "video", codecName: "hevc" },
      { codecType: "audio", codecName: "aac" },
    ]);
  });

  it("fails with ffmpeg's errors on a file it can't read", async () => {
    const ffmpeg = await Ffmpeg.find({ folder: testFfmpegDir(), logger: silentLogger });
    const garbage = join(folder, "garbage");
    await writeFile(garbage, "not a video at all");
    await expect(ffmpeg.probe(garbage)).rejects.toBeInstanceOf(FfmpegFailed);
  });

  it("kills a run past its timeout and fails it", async () => {
    // Both tools sleep, writing the pid the run kills: `exec` keeps it the same process.
    const tools = join(folder, "bin");
    await mkdir(tools);
    for (const tool of ["ffmpeg", "ffprobe"]) {
      const script = join(tools, tool);
      await writeFile(script, `#!/bin/sh\necho $$ > "$(dirname "$0")/pid"\nexec sleep 30\n`);
      await chmod(script, 0o755);
    }
    const ffmpeg = await Ffmpeg.find({ folder: tools, logger: silentLogger, runTimeoutMs: 300 });
    const started = Date.now();
    await expect(ffmpeg.probe(join(folder, "any.mov"))).rejects.toThrow(
      new FfmpegFailed("ffprobe ran past 300 ms"),
    );
    expect(Date.now() - started).toBeLessThan(5000);
    const pid = Number((await readFile(join(tools, "pid"), "utf8")).trim());
    expect(pid).toBeGreaterThan(0);
    expect(() => process.kill(pid, 0)).toThrow(expect.objectContaining({ code: "ESRCH" }));
  });
});

describe("videoContainerOf", () => {
  const mov = "mov,mp4,m4a,3gp,3g2,mj2";
  const video = { codecType: "video", codecName: "h264" };
  const probed = (fields: Partial<ProbedMedia>): ProbedMedia => ({
    formatName: mov,
    majorBrand: undefined,
    durationSeconds: 2,
    streams: [video],
    ...fields,
  });

  it("keeps a QuickTime file a MOV and any other brand an MP4", () => {
    expect(videoContainerOf(probed({ majorBrand: "qt  " }))).toBe("mov");
    expect(videoContainerOf(probed({ majorBrand: "isom" }))).toBe("mp4");
    expect(videoContainerOf(probed({}))).toBe("mp4");
  });

  it("stores a WebM only with WebM's codecs, otherwise Matroska", () => {
    const vp9 = { codecType: "video", codecName: "vp9" };
    const opus = { codecType: "audio", codecName: "opus" };
    const subtitles = { codecType: "subtitle", codecName: "ass" };
    const matroska = "matroska,webm";
    expect(
      videoContainerOf(probed({ formatName: matroska, streams: [vp9, opus, subtitles] })),
    ).toBe("webm");
    expect(videoContainerOf(probed({ formatName: matroska, streams: [video, opus] }))).toBe(
      "matroska",
    );
  });

  it("takes no HEIF image, no file without video and no other container for a video", () => {
    expect(videoContainerOf(probed({ majorBrand: "heic" }))).toBeUndefined();
    expect(videoContainerOf(probed({ majorBrand: "mif1" }))).toBeUndefined();
    expect(
      videoContainerOf(probed({ streams: [{ codecType: "audio", codecName: "aac" }] })),
    ).toBeUndefined();
    expect(videoContainerOf(probed({ formatName: "png_pipe" }))).toBeUndefined();
  });
});
