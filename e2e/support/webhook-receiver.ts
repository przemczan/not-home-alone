import { createServer, type IncomingHttpHeaders } from "node:http";
import { networkInterfaces } from "node:os";

/** One call a webhook made. */
export interface WebhookCall {
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

export interface WebhookReceiver {
  readonly address: string;
  readonly calls: readonly WebhookCall[];
  readonly close: () => Promise<void>;
}

/**
 * This machine's own address in a private network: a webhook never calls loopback, even one marked
 * as in the home network. Undefined on a machine with no network.
 */
export function homeNetworkAddress(): string | undefined {
  return Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .find(
      ({ family, internal, address }) =>
        family === "IPv4" &&
        !internal &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address),
    )?.address;
}

/** The other side of a webhook: it keeps every call and answers 204. */
export async function startWebhookReceiver(host: string): Promise<WebhookReceiver> {
  const calls: WebhookCall[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => (body += chunk));
    request.on("end", () => {
      calls.push({ headers: request.headers, body });
      response.writeHead(204).end();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, host, resolve);
  });
  const listening = server.address();
  if (listening === null || typeof listening === "string") {
    throw new Error("The webhook receiver has no port");
  }
  return {
    address: `http://${host}:${String(listening.port)}/family`,
    calls,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => {
          if (error === undefined) resolve();
          else reject(error);
        });
        server.closeAllConnections();
      }),
  };
}
