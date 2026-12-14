// The run environment builds its image from .devcontainer/ alone, so its Dockerfile can't reach
// this script or pins.json: .devcontainer/ffmpeg/ holds a copy of both. These checks fail when the
// copy drifts, so the tests' ffmpeg stays the one a release ships.
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { loadPins } from "../pins.ts";
import { ffmpegPinsEnv } from "./pins-env.ts";

const script = new URL("./build-ffmpeg.sh", import.meta.url);
const copy = new URL("../../../.devcontainer/ffmpeg/build-ffmpeg.sh", import.meta.url);
const pinsEnvCopy = new URL("../../../.devcontainer/ffmpeg/pins.env", import.meta.url);

describe("the run environment's copy of the ffmpeg build", () => {
  it("is the build script byte for byte", async () => {
    const [original, copied] = await Promise.all([readFile(script), readFile(copy)]);

    expect(
      copied.equals(original),
      "copy scripts/release/ffmpeg/build-ffmpeg.sh to .devcontainer/ffmpeg/",
    ).toBe(true);
  });

  it("has the pins of scripts/release/pins.json", async () => {
    const [pins, copied] = await Promise.all([loadPins(), readFile(pinsEnvCopy, "utf8")]);

    expect(copied).toBe(ffmpegPinsEnv(pins));
  });
});
