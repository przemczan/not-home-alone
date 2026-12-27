import {
  problemTypes,
  type AiProvider,
  type AiProviderTestResult,
  type JustSayIt,
  type Notification,
  type ProblemType,
  type SentTo,
  type Suggestions,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { pino } from "pino";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { auditEntries, auditRows } from "../../../test/support/audit.ts";
import { makeFamily, type Family, type SignedInTestMember } from "../../../test/support/members.ts";
import { apiHeaders } from "../../test-support/test-app.ts";
import type {
  OutgoingRequest,
  OutgoingRequestResult,
  OutgoingRequests,
} from "../outgoing-requests/outgoing-request.ts";

const SETTINGS = "/api/v1/integrations/ai-provider";
const TEST = `${SETTINGS}/test`;
const MODELS = `${SETTINGS}/models`;
const JUST_SAY_IT = "/api/v1/just-say-it";
const KEY = "sk-very-secret";
const SENTENCE = "dentist Friday at 5, buy milk, remind Tomek about the bins";

const unsaid = { endDate: "", endTime: "", place: "", quantity: 0, unit: "none", people: [] };
const milk = { ...unsaid, kind: "shopping-item", title: "milk", date: "", time: "" };
const dentist = {
  ...unsaid,
  kind: "event",
  title: "Dentist",
  date: "2026-03-06",
  time: "17:00",
};
const bins = {
  ...unsaid,
  kind: "task",
  title: "Take the bins out",
  date: "",
  time: "",
  people: ["Tomek"],
};

/** A provider on no network: keeps every request and answers as the test sets. */
class FakeProvider implements OutgoingRequests {
  readonly requests: OutgoingRequest[] = [];
  answer: (request: OutgoingRequest) => OutgoingRequestResult | Promise<OutgoingRequestResult> =
    () => openAi([milk]);

  send(request: OutgoingRequest): Promise<OutgoingRequestResult> {
    this.requests.push(request);
    return Promise.resolve(this.answer(request));
  }

  sendForStatus(): Promise<never> {
    return Promise.reject(new Error("A provider's answer is always read"));
  }
}

function answered(status: number, body: unknown): OutgoingRequestResult {
  return { kind: "answered", status, body: Buffer.from(JSON.stringify(body)) };
}

function openAi(suggestions: readonly object[], finishReason = "stop"): OutgoingRequestResult {
  const content = JSON.stringify({ suggestions });
  return answered(200, { choices: [{ finish_reason: finishReason, message: { content } }] });
}

function claude(suggestions: readonly object[], stopReason = "end_turn"): OutgoingRequestResult {
  return answered(200, {
    stop_reason: stopReason,
    content: [
      { type: "thinking", thinking: "…" },
      { type: "text", text: JSON.stringify({ suggestions }) },
    ],
  });
}

const local = {
  kind: "openai-compatible",
  address: "http://192.168.1.20:11434/v1",
  homeNetwork: true,
  key: KEY,
  model: "llama",
};
const claudeConnection = {
  kind: "claude",
  address: null,
  homeNetwork: false,
  key: KEY,
  model: "claude-haiku-5-5",
};
const use = { on: true, modules: ["calendar", "shopping-list", "tasks"], childrenMayUse: false };

let family: Family;
let provider: FakeProvider;
let logLines: string[];
let admin: SignedInTestMember;

beforeEach(async () => {
  provider = new FakeProvider();
  logLines = [];
  family = await makeFamily({
    outgoingRequests: provider,
    apiRateLimit: { limit: 10_000, windowMs: 60_000 },
    logger: pino({ level: "trace" }, { write: (line: string) => logLines.push(line) }),
  });
  admin = await family.makeSignedInMember({ role: "parent", isAdmin: true, displayName: "Anna" });
});
afterEach(async () => {
  await family.close();
});

function call(
  member: SignedInTestMember,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  payload?: object,
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method,
    url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(payload === undefined ? {} : { payload }),
  });
}

/** Tests the connection and turns it on, as an admin does. */
async function connect(connection: object = local, changed: object = {}): Promise<void> {
  const tested = await call(admin, "POST", TEST, connection);
  expect(tested.json(), tested.body).toMatchObject({ passed: true, failure: null });
  const saved = await call(admin, "PUT", SETTINGS, { ...connection, ...use, ...changed });
  expect(saved.statusCode, saved.body).toBe(200);
  provider.requests.length = 0;
}

const testClaude = () => call(admin, "POST", TEST, claudeConnection);
const refuseKey = () => answered(401, {});

const atHome: SentTo = { receiver: "home-network", host: null };
const toClaude: SentTo = { receiver: "claude", host: null };

const say = (member: SignedInTestMember, sentence = SENTENCE, sentTo = atHome) =>
  call(member, "POST", JUST_SAY_IT, { sentence, sentTo });

async function currentProvider(): Promise<AiProvider | null> {
  const response = await call(admin, "GET", SETTINGS);
  return response.json<{ provider: AiProvider | null }>().provider;
}

async function justSayItFor(member: SignedInTestMember): Promise<JustSayIt> {
  return (await call(member, "GET", JUST_SAY_IT)).json<JustSayIt>();
}

async function setPermissions(member: SignedInTestMember, permissions: object): Promise<void> {
  const url = `/api/v1/members/${member.member.id}/permissions`;
  const response = await call(admin, "PUT", url, { permissions });
  expect(response.statusCode, response.body).toBe(200);
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.json(), response.body).toMatchObject({ status, type });
}

function sentBody(request: OutgoingRequest | undefined): Record<string, unknown> {
  return z.record(z.string(), z.unknown()).parse(JSON.parse(request?.body ?? "{}"));
}

describe("the AI provider's settings", () => {
  it("are an admin's only, and off until a test of this very connection passes", async () => {
    const parent = await family.makeSignedInMember({ role: "parent" });
    expectProblem(await call(parent, "GET", SETTINGS), 403, problemTypes.forbidden);
    expect(await currentProvider()).toBeNull();

    const change = { ...local, ...use };
    const untested = await call(admin, "PUT", SETTINGS, change);
    expectProblem(untested, 409, problemTypes.aiProviderNotTested);
    expect(await currentProvider()).toBeNull();

    await connect();
    const otherModel = await call(admin, "PUT", SETTINGS, { ...change, model: "other" });
    expectProblem(otherModel, 409, problemTypes.aiProviderNotTested);
    expect(await currentProvider()).toMatchObject({ on: true, tested: true, model: "llama" });
  });

  it("never answer, log or audit the key, and store it sealed", async () => {
    await connect();
    const settings = await call(admin, "GET", SETTINGS);
    expect(settings.json()).toMatchObject({ provider: { keySet: true } });

    const row = family.database.sqlite
      .prepare<[], { sealed_key: Buffer }>("SELECT sealed_key FROM ai_provider")
      .get();
    expect(row?.sealed_key.includes(KEY)).toBe(false);
    expect(settings.body).not.toContain(KEY);
    expect(JSON.stringify(auditRows(family))).not.toContain(KEY);
    expect(logLines.join("")).not.toContain(KEY);
    expect(auditEntries(family, "settings.changed").at(-1)?.details).toMatchObject({
      setting: "ai-provider",
      keyChanged: true,
      before: { kind: null, keySet: false },
      after: { address: local.address, keySet: true },
    });
  });

  it("keep the key for the same address, and never send it to a new one", async () => {
    await connect();
    const { key: _key, ...withoutKey } = local;
    await call(admin, "POST", TEST, withoutKey);
    expect(provider.requests.at(-1)?.headers).toMatchObject({ authorization: `Bearer ${KEY}` });

    const moved = { ...withoutKey, address: "http://192.168.1.21:11434/v1" };
    await call(admin, "POST", TEST, moved);
    expect(provider.requests.at(-1)?.headers).not.toHaveProperty("authorization");
    await call(admin, "PUT", SETTINGS, { ...moved, ...use, on: false });
    expect(await currentProvider()).toMatchObject({ address: moved.address, keySet: false });
  });

  it("remove the provider with its key", async () => {
    await connect();
    expect((await call(admin, "DELETE", SETTINGS)).statusCode).toBe(204);
    expect(await currentProvider()).toBeNull();
    expectProblem(await say(admin), 409, problemTypes.aiProviderOff);
  });

  it("refuse http:// outside the home network and an address for Claude", async () => {
    for (const wrong of [
      { ...local, homeNetwork: false },
      { ...claudeConnection, address: "https://api.example.com/v1" },
    ]) {
      const response = await call(admin, "POST", TEST, wrong);
      expectProblem(response, 400, problemTypes.validationFailed);
    }
    expect(provider.requests).toEqual([]);
  });

  it("list the provider's models", async () => {
    provider.answer = () =>
      answered(200, { data: [{ id: "a", display_name: "Model A" }, { id: "b" }] });
    const response = await call(admin, "POST", MODELS, {
      kind: "claude",
      address: null,
      homeNetwork: false,
      key: KEY,
    });
    expect(response.json()).toEqual({
      models: [
        { id: "a", name: "Model A" },
        { id: "b", name: "b" },
      ],
      failure: null,
    });
    expect(provider.requests[0]).toMatchObject({ method: "GET", reach: "public" });
  });
});

describe("the test", () => {
  it("sends the made-up sentence, and saves the form of request the service takes", async () => {
    provider.answer = (request) => {
      const body = sentBody(request);
      return "max_tokens" in body && JSON.stringify(body["response_format"]).includes("json_object")
        ? openAi([milk])
        : answered(400, { error: { message: "Unsupported parameter" } });
    };
    await call(admin, "POST", TEST, local);
    expect(provider.requests).toHaveLength(4);
    for (const { body } of provider.requests) expect(body).toContain("buy milk");

    await connect();
    await say(admin);
    expect(provider.requests).toHaveLength(1);
    expect(sentBody(provider.requests[0])).toMatchObject({
      max_tokens: 4096,
      response_format: { type: "json_object" },
    });
  });

  it.each<[string, OutgoingRequestResult, AiProviderTestResult["failure"]]>([
    ["a refused key", answered(401, {}), "key-refused"],
    ["used-up credit", answered(429, { error: { code: "insufficient_quota" } }), "no-credit"],
    ["an unknown model", answered(404, {}), "not-found"],
    ["a redirect", answered(302, {}), "not-found"],
    ["no connection", { kind: "failed", reason: "unreachable" }, "unreachable"],
  ])("tells an admin of %s after one request", async (_what, answer, failure) => {
    provider.answer = () => answer;
    const response = await call(admin, "POST", TEST, local);
    expect(response.json()).toMatchObject({ passed: false, failure });
    expect(provider.requests).toHaveLength(1);
  });

  it("doesn't pass on an answer with nothing in it, and is limited", async () => {
    provider.answer = () => claude([]);
    expect((await testClaude()).json()).toMatchObject({
      passed: false,
      failure: "answer-not-usable",
    });
    for (let count = 1; count < 10; count += 1) await testClaude();
    expectProblem(await testClaude(), 429, problemTypes.rateLimited);
  });
});

describe('"Just say it"', () => {
  it("suggests what the sentence says and adds nothing", async () => {
    const tomek = await family.makeSignedInMember({ role: "child", displayName: "Tomek" });
    await connect();
    provider.answer = () => openAi([dentist, milk, bins]);

    const response = await say(admin);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json<Suggestions>().suggestions).toMatchObject([
      { kind: "event", title: "Dentist", start: "2026-03-06T17:00" },
      { kind: "shopping-item", name: "milk" },
      { kind: "task", person: { name: "Tomek", memberId: tomek.member.id } },
    ]);
    const tasks = await call(admin, "GET", "/api/v1/tasks?view=all");
    expect(tasks.json()).toMatchObject({ tasks: [] });
  });

  it("sends only the sentence, the member's date and time, their language and the kinds", async () => {
    provider.answer = () => claude([milk]);
    await connect(claudeConnection, { modules: ["shopping-list", "tasks"] });
    const profile = { timeZone: "Asia/Tokyo", language: "en" };
    const changed = await call(admin, "PATCH", "/api/v1/account/profile", profile);
    expect(changed.statusCode, changed.body).toBe(200);
    await say(admin, "kup mleko", toClaude);

    expect(provider.requests).toHaveLength(1);
    const [request] = provider.requests;
    expect(request).toMatchObject({ reach: "public", method: "POST", timeoutMs: 30_000 });
    expect(request?.url.href).toBe("https://api.anthropic.com/v1/messages");
    expect(request?.headers).toEqual({
      accept: "application/json",
      "content-type": "application/json",
      authorization: `Bearer ${KEY}`,
      "anthropic-version": "2026-10-21",
    });
    const { messages: sentMessages, ...rest } = sentBody(request);
    const messages = z.array(z.object({ content: z.string() })).parse(sentMessages);
    expect(Object.keys(rest).toSorted()).toEqual([
      "max_tokens",
      "model",
      "output_config",
      "system",
    ]);
    expect(messages).toHaveLength(1);
    expect(JSON.parse(messages[0]?.content ?? "")).toEqual({
      sentence: "kup mleko",
      date: "2026-03-01",
      weekday: "Sunday",
      time: "18:00",
      timeZone: "Asia/Tokyo",
      language: "en",
      kinds: ["shopping-item", "task"],
    });
    for (const personal of ["Anna", admin.member.id, admin.member.username]) {
      expect(request?.body).not.toContain(personal);
    }
  });

  it("suggests only what the member may add, and nothing to a Child until allowed", async () => {
    const parent = await family.makeSignedInMember({ role: "parent" });
    const child = await family.makeSignedInMember({ role: "child" });
    await connect();
    await setPermissions(parent, { calendar: "view", tasks: "none" });
    expect(await justSayItFor(parent)).toEqual({
      available: true,
      kinds: ["shopping-item"],
      sentTo: atHome,
      needsAdmin: false,
    });
    provider.answer = () => openAi([dentist, milk]);
    expect((await say(parent)).json()).toMatchObject({ suggestions: [{ name: "milk" }] });

    expect(await justSayItFor(child)).toMatchObject({ available: false, sentTo: null });
    expectProblem(await say(child), 403, problemTypes.forbidden);
    await call(admin, "PUT", SETTINGS, { ...local, ...use, childrenMayUse: true });
    await setPermissions(child, { "shopping-list": "edit" });
    expect((await justSayItFor(child)).kinds).toContain("shopping-item");
  });

  it("sends nothing to a provider the member wasn't told of", async () => {
    await connect();
    const { sentTo } = await justSayItFor(admin);
    provider.answer = () => claude([milk]);
    await connect(claudeConnection);

    expectProblem(
      await say(admin, SENTENCE, sentTo ?? undefined),
      409,
      problemTypes.aiProviderChanged,
    );
    expect(provider.requests).toEqual([]);
  });

  it.each<[string, OutgoingRequestResult, ProblemType]>([
    [
      "no answer in time",
      { kind: "failed", reason: "timed-out" },
      problemTypes.aiProviderNotAnswering,
    ],
    ["a busy provider", answered(529, {}), problemTypes.aiProviderNotAnswering],
    ["a cut answer", openAi([milk], "length"), problemTypes.aiAnswerNotUsable],
    ["a refused sentence", answered(400, {}), problemTypes.aiAnswerNotUsable],
    [
      "nonsense",
      { kind: "answered", status: 200, body: Buffer.from("<html>") },
      problemTypes.aiAnswerNotUsable,
    ],
    ["a refused key", answered(401, {}), problemTypes.aiProviderNeedsAdmin],
  ])("answers a clear problem for %s, asked once", async (_what, answer, type) => {
    await connect();
    provider.answer = () => answer;
    expectProblem(await say(admin), 502, type);
    expect(provider.requests).toHaveLength(1);
  });

  it("alerts admins once until a call works again", async () => {
    await connect(local);
    const alerts = async () => {
      const response = await call(admin, "GET", "/api/v1/notifications");
      return response
        .json<{ notifications: Notification[] }>()
        .notifications.filter(({ type }) => type === "ai-provider-needs-admin");
    };
    provider.answer = refuseKey;
    await say(admin);
    await say(admin);
    await vi.waitFor(async () => expect(await alerts()).toHaveLength(1));
    expect((await alerts())[0]).toMatchObject({
      params: { context: "key-refused" },
      link: "/settings/integrations",
    });
    expect((await currentProvider())?.needsAdmin).toMatchObject({ reason: "key-refused" });
    expect((await justSayItFor(admin)).needsAdmin).toBe(true);

    provider.answer = () => openAi([]);
    expect((await say(admin)).json()).toEqual({ suggestions: [] });
    expect((await currentProvider())?.needsAdmin).toBeNull();
    provider.answer = refuseKey;
    await say(admin);
    await vi.waitFor(async () => expect(await alerts()).toHaveLength(2));
  });

  it("never logs the sentence or its answer", async () => {
    await connect();
    provider.answer = () => openAi([{ ...milk, title: "unusual answer" }]);
    await say(admin, "unusual sentence");
    provider.answer = () => answered(400, { error: { message: "unusual answer" } });
    await say(admin, "unusual sentence");
    expect(logLines.join("")).toContain("gave no suggestions");
    expect(logLines.join("")).not.toContain("unusual");
  });

  it("takes 30 sentences an hour from a member", async () => {
    await connect();
    for (let count = 0; count < 30; count += 1) expect((await say(admin)).statusCode).toBe(200);
    expectProblem(await say(admin), 429, problemTypes.rateLimited);
    family.clock.advance({ minutes: 61 });
    expect((await say(admin)).statusCode).toBe(200);
  });

  it("asks one sentence at a time per member, 4 in all, and stops once the member leaves", async () => {
    const others = [];
    for (let count = 0; count < 4; count += 1) {
      others.push(await family.makeSignedInMember({ role: "parent" }));
    }
    await connect();
    const finish: (() => void)[] = [];
    provider.answer = ({ signal }) =>
      new Promise((resolve) => {
        finish.push(() => resolve(openAi([milk])));
        signal?.addEventListener("abort", () => resolve({ kind: "failed", reason: "cancelled" }));
      });
    // Over a real connection, as only one can be closed by the member.
    const address = await family.app.listen({ host: "127.0.0.1", port: 0 });
    const left = new AbortController();
    const leaving = fetch(`${address}${JUST_SAY_IT}`, {
      method: "POST",
      headers: { ...apiHeaders, "content-type": "application/json", cookie: admin.cookie },
      body: JSON.stringify({ sentence: SENTENCE, sentTo: atHome }),
      signal: left.signal,
    }).catch(() => "left");
    const waiting = others.slice(0, 3).map((member) => say(member));
    await vi.waitFor(() => expect(provider.requests).toHaveLength(4));

    expectProblem(await say(admin), 429, problemTypes.rateLimited);
    const [, , , fifth = admin] = others;
    expectProblem(await say(fifth), 502, problemTypes.aiProviderNotAnswering);

    left.abort();
    expect(await leaving).toBe("left");
    await vi.waitFor(() =>
      expect(provider.requests.filter(({ signal }) => signal?.aborted)).toHaveLength(1),
    );
    const next = say(admin);
    await vi.waitFor(() => expect(provider.requests).toHaveLength(5));
    for (const done of finish) done();
    for (const response of await Promise.all([...waiting, next])) {
      expect(response.statusCode, response.body).toBe(200);
    }
  });
});
