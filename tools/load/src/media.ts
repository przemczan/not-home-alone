// The baseline's media step: a Parent of the seeded family sends each media sample in General as
// the web app does, uploading it over tus and posting a message with it, and waits until the
// message's file has its thumbnail and display copy (docs/chat/decisions/0014-images-and-video-as-built.md).
// One file at a time, as the server prepares one at a time in its one media slot.
import { setTimeout as sleep } from "node:timers/promises";
import type { ChatMessageFile } from "@nothomealone/contracts";
import type { ApiSession } from "./api.ts";
import { mediaFixtureNames, mediaSample, type MediaSample } from "./media-samples.ts";
import { signedIn, type Family } from "./seed.ts";
import { uploadFile } from "./uploads.ts";

const POLL_MS = 1000;

export interface MediaOptions {
  readonly baseUrl: string;
  readonly origin: string;
  readonly family: Family;
  /** Where samples are made and fetched, kept between runs. */
  readonly directory: string;
  /** Whether pinned samples are downloaded; off, the committed small files stand in. */
  readonly download: boolean;
  /** The most one file may take from its post until its copies are served. */
  readonly timeoutSeconds: number;
  readonly log: (line: string) => void;
}

/** One file sent: the sample used and how long each part took. */
export interface MediaFileReport {
  readonly sample: Omit<MediaSample, "path">;
  readonly kind: ChatMessageFile["kind"];
  readonly uploadSeconds: number;
  /** From the post until the copies were served; the server prepares the file in the post. */
  readonly copiesSeconds: number;
  /** The upright picture's size the server gives, or its poster's for a video. */
  readonly width: number | null;
  readonly height: number | null;
}

export interface MediaReport {
  readonly conversationId: string;
  readonly files: readonly MediaFileReport[];
}

function secondsSince(start: number): number {
  return Math.round(performance.now() - start) / 1000;
}

async function generalOf(session: ApiSession): Promise<string> {
  const general = (await session.listConversations()).find(
    (conversation) => conversation.kind === "general",
  );
  if (general === undefined) throw new Error("The member sees no General conversation");
  return general.id;
}

/** Whether a copy's route serves it now. */
async function served(session: ApiSession, url: string): Promise<boolean> {
  const response = await session.send(url, { method: "HEAD" });
  return response.ok;
}

/** The message's file as the conversation's newest page gives it now. */
async function fileNow(
  session: ApiSession,
  conversationId: string,
  messageId: string,
): Promise<ChatMessageFile | undefined> {
  const message = (await session.listMessages(conversationId)).find(
    (candidate) => candidate.id === messageId,
  );
  return message?.files[0];
}

/**
 * Waits until the message's file has its thumbnail and display copy and both are served. The
 * server makes them before the post answers, so this finds them at once; it waits in case they
 * come later. A file posted without copies failed its preparation, or wasn't media the server
 * reads, and never gets them: that fails at once.
 */
async function copiesReady(
  session: ApiSession,
  conversationId: string,
  posted: ChatMessageFile,
  messageId: string,
  deadline: number,
): Promise<ChatMessageFile> {
  if (posted.thumbnailUrl === null || posted.displayUrl === null) {
    throw new Error(
      `The server made no copies of ${posted.name}: it was shared as a ${posted.kind} without a thumbnail or display copy`,
    );
  }
  for (;;) {
    const file = await fileNow(session, conversationId, messageId);
    if (
      file !== undefined &&
      file.thumbnailUrl !== null &&
      file.displayUrl !== null &&
      (await served(session, file.thumbnailUrl)) &&
      (await served(session, file.displayUrl))
    ) {
      return file;
    }
    if (Date.now() >= deadline) {
      throw new Error(`${posted.name}'s thumbnail and display copy weren't served in time`);
    }
    await sleep(POLL_MS);
  }
}

async function sendSample(
  session: ApiSession,
  conversationId: string,
  sample: MediaSample,
  timeoutSeconds: number,
): Promise<MediaFileReport> {
  const uploadStart = performance.now();
  const fileId = await uploadFile(session, sample);
  const uploadSeconds = secondsSince(uploadStart);

  const postStart = performance.now();
  const deadline = Date.now() + timeoutSeconds * 1000;
  let message;
  try {
    message = await session.postMessage(
      conversationId,
      { text: `Media step: ${sample.fixture}`, fileIds: [fileId] },
      AbortSignal.timeout(timeoutSeconds * 1000),
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new Error(
        `The post of ${sample.name} wasn't answered within ${String(timeoutSeconds)} s`,
        { cause: error },
      );
    }
    throw error;
  }
  const posted = message.files[0];
  if (posted === undefined) throw new Error(`The message posted with ${sample.name} has no file`);
  const file = await copiesReady(session, conversationId, posted, message.id, deadline);
  const { path: _path, ...used } = sample;
  return {
    sample: used,
    kind: file.kind,
    uploadSeconds,
    copiesSeconds: secondsSince(postStart),
    width: file.width,
    height: file.height,
  };
}

function describe(sample: Omit<MediaSample, "path">): string {
  const size =
    sample.width === null || sample.height === null
      ? ""
      : `, ${String(sample.width)}x${String(sample.height)}`;
  return `${sample.name} (${sample.source}, ${(sample.bytes / (1024 * 1024)).toFixed(1)} MiB${size})`;
}

/** Sends every fixture in turn; the first that fails fails the step, naming its file. */
export async function runMedia(options: MediaOptions): Promise<MediaReport> {
  const member = options.family.members[0];
  if (member === undefined) throw new Error("The media step needs a seeded member");
  const session = await signedIn(member, options.baseUrl, options.origin);
  const conversationId = await generalOf(session);
  const files: MediaFileReport[] = [];
  for (const fixture of mediaFixtureNames) {
    const sample = await mediaSample(fixture, options);
    options.log(`Sending ${fixture}: ${describe(sample)}`);
    const report = await sendSample(session, conversationId, sample, options.timeoutSeconds);
    options.log(
      `${sample.name}: uploaded in ${String(report.uploadSeconds)} s, copies served ${String(report.copiesSeconds)} s after the post`,
    );
    files.push(report);
  }
  return { conversationId, files };
}

/** One line per sample, for figures.txt: which file stood in for each fixture. */
export function describeSamples(report: MediaReport): string {
  return report.files
    .map(
      (file) =>
        `media ${file.sample.fixture}: ${describe(file.sample)}, ${file.kind}, copies in ${String(file.copiesSeconds)} s`,
    )
    .join("\n");
}
