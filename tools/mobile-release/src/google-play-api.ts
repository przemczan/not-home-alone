// The Google Play Developer API (v3) for Publish to Play, signed in as a service account with node:crypto
// (no dependencies). Changes go through an edit: opened, changed, then committed or discarded as a whole.
// https://developers.google.com/android-publisher/edits

import { sign } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { extname } from "node:path";
import type { TrackRelease } from "./track-releases.ts";

const SCOPE = "https://www.googleapis.com/auth/androidpublisher";
const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";
const UPLOAD_API =
  "https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications";
const NOT_SENT_FOR_REVIEW = "changesNotSentForReview";
const STATUSES: readonly unknown[] = ["completed", "draft", "inProgress", "halted"];

export type FetchFunction = typeof globalThis.fetch;
export const IMAGE_TYPES = ["icon", "featureGraphic", "phoneScreenshots"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export class GooglePlayError extends Error {
  override readonly name = "GooglePlayError";
}

/** An HTTP error Play answered with. */
class PlayResponseError extends GooglePlayError {
  readonly status: number;
  readonly body: string;

  constructor(what: string, status: number, body: string) {
    super(`${what} -> HTTP ${status}: ${body.slice(0, 1000)}`);
    this.status = status;
    this.body = body;
  }
}

export interface ServiceAccount {
  readonly client_email: string;
  readonly private_key: string;
  readonly token_uri: string;
}

export interface ListingTexts {
  readonly title: string;
  readonly shortDescription: string;
  readonly fullDescription: string;
}

export interface CommittedEdit {
  /** False when the changes wait in Play Console for someone to send them for review. */
  readonly sentForReview: boolean;
}

/** An open edit of a Play listing: change it, then `commit` or `discard` it as a whole. */
export interface PlayEdit {
  /** Version codes of every bundle the app has on Play, on any track. */
  bundleVersionCodes(): Promise<number[]>;
  /** Uploads an .aab (resumable, as Play wants for large files), returns its version code. */
  uploadBundle(aabPath: string): Promise<number>;
  trackReleases(track: string): Promise<TrackRelease[]>;
  setTrackReleases(track: string, releases: readonly TrackRelease[]): Promise<void>;
  updateListing(language: string, texts: ListingTexts): Promise<void>;
  /** Replaces all of a language's images of one type with [files]. */
  replaceImages(language: string, imageType: ImageType, files: readonly string[]): Promise<void>;
  commit(): Promise<CommittedEdit>;
  discard(): Promise<void>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTrackRelease(value: unknown): value is TrackRelease {
  if (!isRecord(value) || !STATUSES.includes(value["status"])) return false;
  const codes = value["versionCodes"];
  return codes === undefined || (Array.isArray(codes) && codes.every((c) => typeof c === "string"));
}

/** Parses and checks a service account key file's text. */
export function parseServiceAccount(json: string): ServiceAccount {
  let key: unknown;
  try {
    key = JSON.parse(json);
  } catch {
    throw new GooglePlayError("The service account key is not JSON");
  }
  const field = (name: string): string => {
    const value = isRecord(key) ? key[name] : undefined;
    if (typeof value !== "string" || value === "") {
      throw new GooglePlayError(`The service account key has no "${name}"`);
    }
    return value;
  };
  return {
    client_email: field("client_email"),
    private_key: field("private_key"),
    token_uri: field("token_uri"),
  };
}

/** The content type of an image file, by its extension. */
export function imageContentType(file: string): string {
  const extension = extname(file).toLowerCase();
  if (extension === ".png") return "image/png";
  if (extension === ".jpg" || extension === ".jpeg") return "image/jpeg";
  throw new GooglePlayError(`${file} is not a .png or .jpg image`);
}

/** An open edit of [packageName]'s Play listing, signed in with [serviceAccountJson] (a key file's text). */
export async function openEdit(
  packageName: string,
  serviceAccountJson: string,
  fetchFunction: FetchFunction = globalThis.fetch,
): Promise<PlayEdit> {
  const token = await accessToken(parseServiceAccount(serviceAccountJson), fetchFunction);
  const authorization = { Authorization: `Bearer ${token}` };

  async function call(method: string, path: string, body?: unknown): Promise<unknown> {
    const response = await fetchFunction(`${API}/${packageName}${path}`, {
      method,
      headers: { ...authorization, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return parsed(response, `${method} ${path}`);
  }

  const edit = `/edits/${stringField(await call("POST", "/edits", {}), "id")}`;
  return {
    async bundleVersionCodes() {
      const bundles = listField(await call("GET", `${edit}/bundles`), "bundles");
      return bundles.map((bundle) => numberField(bundle, "versionCode"));
    },
    async uploadBundle(aabPath) {
      const start = await fetchFunction(
        `${UPLOAD_API}/${packageName}${edit}/bundles?uploadType=resumable`,
        {
          method: "POST",
          headers: {
            ...authorization,
            "X-Upload-Content-Type": "application/octet-stream",
            "X-Upload-Content-Length": String((await stat(aabPath)).size),
          },
        },
      );
      await parsed(start, "start bundle upload");
      const location = start.headers.get("location");
      if (location === null) throw new GooglePlayError("start bundle upload: no upload location");
      const upload = await fetchFunction(location, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: await readFile(aabPath),
      });
      return numberField(await parsed(upload, "bundle upload"), "versionCode");
    },
    async trackReleases(track) {
      const releases = listField(await call("GET", `${edit}/tracks/${track}`), "releases");
      return releases.filter((release) => isTrackRelease(release));
    },
    async setTrackReleases(track, releases) {
      await call("PUT", `${edit}/tracks/${track}`, { track, releases });
    },
    async updateListing(language, { title, shortDescription, fullDescription }) {
      const body = { language, title, shortDescription, fullDescription };
      await call("PUT", `${edit}/listings/${language}`, body);
    },
    async replaceImages(language, imageType, files) {
      const path = `${edit}/listings/${language}/${imageType}`;
      await call("DELETE", path);
      for (const file of files) {
        const response = await fetchFunction(
          `${UPLOAD_API}/${packageName}${path}?uploadType=media`,
          {
            method: "POST",
            headers: { ...authorization, "Content-Type": imageContentType(file) },
            body: await readFile(file),
          },
        );
        await parsed(response, `upload ${file}`);
      }
    },
    async commit() {
      try {
        await call("POST", `${edit}:commit`);
        return { sentForReview: true };
      } catch (error) {
        if (!mustBeSentForReviewByHand(error)) throw error;
      }
      // Only when Play asks for it: Play refuses the parameter while it can send changes by itself.
      await call("POST", `${edit}:commit?${NOT_SENT_FOR_REVIEW}=true`);
      return { sentForReview: false };
    },
    async discard() {
      await call("DELETE", edit);
    },
  };
}

/** Whether Play refused a commit because the app's changes can't be sent for review automatically. */
function mustBeSentForReviewByHand(error: unknown): boolean {
  return (
    error instanceof PlayResponseError &&
    error.status === 400 &&
    error.body.includes(NOT_SENT_FOR_REVIEW)
  );
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/** An OAuth access token for the service account (a signed JWT exchanged at its token URI). */
async function accessToken(
  serviceAccount: ServiceAccount,
  fetchFunction: FetchFunction,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: "RS256", typ: "JWT" });
  const claims = encode({
    iss: serviceAccount.client_email,
    scope: SCOPE,
    aud: serviceAccount.token_uri,
    iat: now,
    exp: now + 3600,
  });
  const unsigned = `${header}.${claims}`;
  const signature = sign("RSA-SHA256", Buffer.from(unsigned), serviceAccount.private_key);
  const response = await fetchFunction(serviceAccount.token_uri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature.toString("base64url")}`,
    }),
  });
  return stringField(await parsed(response, "service account sign-in"), "access_token");
}

async function parsed(response: Response, what: string): Promise<unknown> {
  const text = await response.text();
  if (!response.ok) throw new PlayResponseError(what, response.status, text);
  return text ? JSON.parse(text) : {};
}

function stringField(body: unknown, name: string): string {
  const value = isRecord(body) ? body[name] : undefined;
  if (typeof value !== "string") throw new GooglePlayError(`Play's answer has no "${name}"`);
  return value;
}

function numberField(body: unknown, name: string): number {
  const value = isRecord(body) ? body[name] : undefined;
  if (typeof value !== "number") throw new GooglePlayError(`Play's answer has no "${name}"`);
  return value;
}

/** A list field of Play's answer, empty when Play leaves it out. */
function listField(body: unknown, name: string): unknown[] {
  const value = isRecord(body) ? body[name] : undefined;
  return Array.isArray(value) ? value : [];
}
