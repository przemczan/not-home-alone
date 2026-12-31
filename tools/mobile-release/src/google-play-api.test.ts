import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { openEdit, type FetchFunction } from "./google-play-api.ts";

const TOKEN_URI = "https://oauth2.example/token";
const EDIT =
  "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.example/edits/7";
const SEND_BY_HAND =
  "Changes cannot be sent for review automatically. Please set the query parameter changesNotSentForReview to true.";

const serviceAccount = JSON.stringify({
  client_email: "publisher@example.com",
  private_key: generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({
    type: "pkcs8",
    format: "pem",
  }),
  token_uri: TOKEN_URI,
});

const refusal = (status: number, message: string) =>
  Response.json({ error: { code: status, message } }, { status });

/** An open edit whose commits get [answers] in turn, and the URLs those commits went to. */
async function editAnswering(...answers: Response[]) {
  const commits: string[] = [];
  const fetchFunction = vi.fn<FetchFunction>(async (input) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url === TOKEN_URI) return Response.json({ access_token: "token" });
    if (!url.includes(":commit")) return Response.json({ id: "7" });
    commits.push(url);
    const answer = answers.shift();
    if (answer === undefined) throw new Error(`Unexpected commit: ${url}`);
    return answer;
  });
  return { edit: await openEdit("com.example", serviceAccount, fetchFunction), commits };
}

describe("committing an edit", () => {
  it("lets Play send the changes for review", async () => {
    const { edit, commits } = await editAnswering(Response.json({ id: "7" }));
    expect(await edit.commit()).toEqual({ sentForReview: true });
    expect(commits).toEqual([`${EDIT}:commit`]);
  });

  it("commits the same edit again without sending it for review when Play asks for that", async () => {
    const { edit, commits } = await editAnswering(
      refusal(400, SEND_BY_HAND),
      Response.json({ id: "7" }),
    );
    expect(await edit.commit()).toEqual({ sentForReview: false });
    expect(commits).toEqual([`${EDIT}:commit`, `${EDIT}:commit?changesNotSentForReview=true`]);
  });

  it.each([
    ["another 400", 400, "Only releases with status draft may be created on draft app."],
    ["another status", 403, SEND_BY_HAND],
  ])("fails on %s without a second commit", async (_name, status, message) => {
    const { edit, commits } = await editAnswering(refusal(status, message));
    await expect(edit.commit()).rejects.toThrow(`HTTP ${status}`);
    expect(commits).toHaveLength(1);
  });

  it("fails when Play refuses the second commit too", async () => {
    const { edit } = await editAnswering(
      refusal(400, SEND_BY_HAND),
      refusal(400, "The edit has expired."),
    );
    await expect(edit.commit()).rejects.toThrow("The edit has expired.");
  });
});
