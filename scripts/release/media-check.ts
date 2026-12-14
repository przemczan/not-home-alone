// What the smoke tests ask of the bundled ffmpeg and ffprobe: the arguments the server runs them
// with, and how their answers are read. Release scripts don't import the server's source, so the
// arguments mirror apps/server/src/platform/media/ffmpeg.ts; keep the two the same.

/** The media fixtures the smoke tests run, in apps/server/test-fixtures/media/ (its README). */
export const mediaFixtures = {
  mp4: "video-h264-loci.mp4",
  mov: "video-hevc-rotated.mov",
  heic: "photo-gps-icc.heic",
} as const;

/** The HEIC fixture's size once its `irot` is applied, as width x height. */
export const HEIC_DECODED_SIZE = "240x320";

export type MediaTool = "ffmpeg" | "ffprobe";
export const mediaTools: readonly MediaTool[] = ["ffmpeg", "ffprobe"];

/** Throws unless `-version` printed the tool's own banner. */
export function checkToolVersion(tool: MediaTool, output: string): void {
  if (!output.startsWith(`${tool} version`)) {
    throw new Error(`${tool} -version printed "${output.split("\n")[0] ?? ""}"`);
  }
}

/** `Ffmpeg.probe`'s arguments: every format and stream field, tags included, as JSON. */
export function probeArguments(input: string): string[] {
  return ["-v", "error", "-show_format", "-show_streams", "-of", "json", input];
}

/** `Ffmpeg.strip`'s arguments (docs/chat/decisions/0008), for a MOV or an MP4. */
export function stripArguments(input: string, output: string, muxer: "mov" | "mp4"): string[] {
  return [
    "-nostdin",
    "-v",
    "error",
    "-y",
    "-i",
    input,
    "-map",
    "0:v",
    "-map",
    "0:a?",
    "-c",
    "copy",
    "-map_metadata",
    "-1",
    "-map_metadata:s:v",
    "-1",
    "-map_metadata:s:a",
    "-1",
    "-map_chapters",
    "-1",
    "-movflags",
    "+faststart",
    "-fflags",
    "+bitexact",
    "-f",
    muxer,
    output,
  ];
}

/**
 * `Ffmpeg.decodeHeic`'s arguments (docs/chat/decisions/0009), writing the PNG to `output`, where
 * the server reads it from `pipe:1`.
 */
export function decodeHeicArguments(input: string, output: string): string[] {
  return [
    "-nostdin",
    "-v",
    "error",
    "-threads",
    "1",
    "-i",
    input,
    "-frames:v",
    "1",
    "-filter_threads",
    "1",
    "-threads",
    "1",
    "-c:v",
    "png",
    "-compression_level",
    "1",
    "-f",
    "image2",
    output,
  ];
}

/** The tag names a file's location is shown by: MP4 `loci`, QuickTime Keys and Matroska. */
const locationTagNames: ReadonlySet<string> = new Set([
  "location",
  "location-eng",
  "com.apple.quicktime.location.iso6709",
]);

/** A field of a parsed JSON object; undefined when it is no object or lacks it. */
function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
}

function tagsOf(value: unknown): string[] {
  const tags = field(value, "tags");
  return typeof tags === "object" && tags !== null ? Object.keys(tags) : [];
}

function streamsOf(probe: unknown): unknown[] {
  const streams = field(probe, "streams");
  return Array.isArray(streams) ? streams : [];
}

/** The location tags of ffprobe's JSON, the format's and every stream's; none when stripped. */
export function locationTags(probeJson: string): string[] {
  const probe: unknown = JSON.parse(probeJson);
  return [field(probe, "format"), ...streamsOf(probe)]
    .flatMap(tagsOf)
    .filter((name) => locationTagNames.has(name.toLowerCase()));
}

/** The `codec_type` of each stream in ffprobe's JSON, such as `video` and `audio`. */
export function streamTypes(probeJson: string): string[] {
  return streamsOf(JSON.parse(probeJson)).map((stream) => {
    const type = field(stream, "codec_type");
    return typeof type === "string" ? type : "unknown";
  });
}

/** The first video stream's size in ffprobe's JSON, as width x height; undefined without one. */
export function videoSize(probeJson: string): string | undefined {
  const video = streamsOf(JSON.parse(probeJson)).find(
    (stream) => field(stream, "codec_type") === "video",
  );
  const width = field(video, "width");
  const height = field(video, "height");
  if (typeof width !== "number" || typeof height !== "number") return undefined;
  return `${String(width)}x${String(height)}`;
}

/** A mode's permissions as `tar --verbose` lists them, such as `rwxr-xr-x` for 0755. */
export function permissions(mode: number): string {
  return [6, 3, 0]
    .map((shift) => {
      const bits = (mode >> shift) & 0o7;
      return `${bits & 4 ? "r" : "-"}${bits & 2 ? "w" : "-"}${bits & 1 ? "x" : "-"}`;
    })
    .join("");
}
