// The other sides of a family's connections, as small servers of the load tool's own: a service that
// receives webhooks and an OpenAI-compatible AI provider. Nothing leaves this machine.
import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { networkInterfaces } from "node:os";
import { text } from "node:stream/consumers";

const SECRET_PREFIX = "whsec_";

/** How far a webhook's timestamp may be off, as Standard Webhooks asks a receiver to check. */
const TIMESTAMP_TOLERANCE_SECONDS = 5 * 60;

/** What a webhook's request is signed over, and the signatures it came with. */
export interface SignedWebhook {
  readonly id: string;
  readonly timestamp: string;
  readonly signatures: string;
  readonly body: string;
}

/** Whether a webhook was signed with the secret, lately (docs/integrations/webhooks.md#the-request). */
export function isSignedWith(secret: string, webhook: SignedWebhook, now: Date): boolean {
  const age = Math.abs(now.getTime() / 1000 - Number(webhook.timestamp));
  if (!(age <= TIMESTAMP_TOLERANCE_SECONDS)) return false;
  const expected = createHmac("sha256", Buffer.from(secret.slice(SECRET_PREFIX.length), "base64"))
    .update(`${webhook.id}.${webhook.timestamp}.${webhook.body}`)
    .digest();
  return webhook.signatures.split(" ").some((signature) => {
    const [version, value = ""] = signature.split(",");
    const given = Buffer.from(value, "base64");
    return version === "v1" && given.length === expected.length && timingSafeEqual(given, expected);
  });
}

/** What one webhook's address received. */
export interface ReceivedWebhooks {
  /** Different `webhook-id`s: the events delivered. */
  readonly events: number;
  /** Requests with an id received before, as delivery is at least once. */
  readonly repeats: number;
  readonly badSignatures: number;
}

interface Address {
  readonly secret: string;
  readonly ids: Set<string>;
  repeats: number;
  badSignatures: number;
}

async function listen(server: Server, host: string): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, host, resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The stand-in has no port");
  return address.port;
}

async function close(server: Server): Promise<void> {
  const closed = new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
  server.closeAllConnections();
  await closed;
}

/** Answers with the handler's status; 500 when it fails, so the tool itself never stops for one. */
function serverOf(
  handle: (request: IncomingMessage, response: ServerResponse) => Promise<void>,
): Server {
  return createServer((request, response) => {
    handle(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
}

/**
 * This machine's address in its private network: a webhook never calls loopback, even one marked as
 * in the home network.
 */
function homeNetworkAddress(): string {
  const found = Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .find(
      ({ family, internal, address }) =>
        family === "IPv4" &&
        !internal &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address),
    );
  if (found === undefined) {
    throw new Error("Webhooks need this machine to have a private IPv4 address, and it has none");
  }
  return found.address;
}

/** A service that receives webhooks, each at a path of its own, and checks every signature. */
export class WebhookReceiver {
  readonly #server: Server;
  readonly #addresses = new Map<string, Address>();
  #baseAddress = "";

  constructor() {
    this.#server = serverOf(async (request, response) => {
      const body = await text(request);
      const address = this.#addresses.get(request.url ?? "");
      if (address === undefined) {
        response.writeHead(404).end();
        return;
      }
      const header = (name: string): string => String(request.headers[name] ?? "");
      const id = header("webhook-id");
      const signed = {
        id,
        timestamp: header("webhook-timestamp"),
        signatures: header("webhook-signature"),
        body,
      };
      if (!isSignedWith(address.secret, signed, new Date())) address.badSignatures++;
      else if (address.ids.has(id)) address.repeats++;
      else address.ids.add(id);
      response.writeHead(204).end();
    });
  }

  async start(): Promise<void> {
    const host = homeNetworkAddress();
    this.#baseAddress = `http://${host}:${String(await listen(this.#server, host))}`;
  }

  addressOf(path: string): string {
    return `${this.#baseAddress}${path}`;
  }

  /** Receives at the path from now on, checking against the webhook's secret. */
  receive(path: string, secret: string): void {
    this.#addresses.set(path, { secret, ids: new Set(), repeats: 0, badSignatures: 0 });
  }

  received(): readonly ReceivedWebhooks[] {
    return [...this.#addresses.values()].map(({ ids, repeats, badSignatures }) => ({
      events: ids.size,
      repeats,
      badSignatures,
    }));
  }

  close(): Promise<void> {
    return close(this.#server);
  }
}

export const STAND_IN_MODEL = "load-tool-stand-in";

/** What the stand-in finds in every sentence, the connection test's "buy milk" included. */
const FOUND = {
  suggestions: [
    {
      kind: "shopping-item",
      title: "milk",
      date: "",
      time: "",
      endDate: "",
      endTime: "",
      place: "",
      quantity: 0,
      unit: "none",
      people: [],
    },
  ],
};

/** An OpenAI-compatible service with one model, as a local model's, which answers at once. */
export class StandInProvider {
  readonly #server: Server;
  #address = "";

  constructor() {
    this.#server = serverOf(async (request, response) => {
      await text(request);
      const answer = (status: number, body: object): void => {
        response.writeHead(status, { "content-type": "application/json" });
        response.end(JSON.stringify(body));
      };
      if (request.method === "GET" && request.url === "/v1/models") {
        answer(200, { object: "list", data: [{ id: STAND_IN_MODEL, object: "model" }] });
      } else if (request.method === "POST" && request.url === "/v1/chat/completions") {
        const message = { role: "assistant", content: JSON.stringify(FOUND) };
        answer(200, {
          object: "chat.completion",
          model: STAND_IN_MODEL,
          choices: [{ index: 0, finish_reason: "stop", message }],
        });
      } else {
        answer(404, { error: { message: "Not found" } });
      }
    });
  }

  /** The base address an admin connects. */
  get address(): string {
    return this.#address;
  }

  async start(): Promise<void> {
    const host = "127.0.0.1";
    this.#address = `http://${host}:${String(await listen(this.#server, host))}/v1`;
  }

  close(): Promise<void> {
    return close(this.#server);
  }
}
