import { pino } from "pino";
import { SMTPServer, type SMTPServerOptions } from "smtp-server";
import { afterEach, describe, expect, it } from "vitest";
import type { MailServerConnection } from "./email-settings.ts";
import type { EmailMessage } from "./mail-sender.ts";
import { failureOf, mailServerAnswerOf, SmtpMailSender } from "./smtp-mail-sender.ts";

const USERNAME = "family@example.com";
const PASSWORD = "s3cret smtp password";

const message: EmailMessage = {
  to: "member@example.org",
  subject: "Test email from NotHomeAlone",
  text: "The plain text part.",
  html: "<p>The HTML part.</p>",
};

/** One email the test server took: its envelope and its raw message. */
interface Delivery {
  readonly from: string | undefined;
  readonly to: readonly string[];
  readonly raw: string;
}

interface TestSmtpServer {
  readonly port: number;
  readonly deliveries: Delivery[];
  close(): Promise<void>;
}

const servers: TestSmtpServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map(async (server) => server.close()));
});

/** An SMTP server on 127.0.0.1 with no TLS, which signs in only USERNAME with PASSWORD. */
async function smtpServer(options: SMTPServerOptions = {}): Promise<TestSmtpServer> {
  const deliveries: Delivery[] = [];
  const server = new SMTPServer({
    secure: false,
    disabledCommands: ["STARTTLS"],
    allowInsecureAuth: true,
    authOptional: true,
    logger: false,
    onAuth(auth, _session, callback) {
      if (auth.username === USERNAME && auth.password === PASSWORD) {
        callback(null, { user: auth.username });
      } else {
        callback(new Error("Invalid username or password"));
      }
    },
    onData(stream, session, callback) {
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("end", () => {
        const { mailFrom, rcptTo } = session.envelope;
        deliveries.push({
          from: mailFrom === false ? undefined : mailFrom.address,
          to: rcptTo.map((recipient) => recipient.address),
          raw: Buffer.concat(chunks).toString("utf8"),
        });
        callback();
      });
    },
    ...options,
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      resolve();
    });
  });
  const address = server.server.address();
  if (address === null || typeof address === "string") throw new Error("No port to listen on");
  const { port } = address;
  let closed = false;
  const made: TestSmtpServer = {
    port,
    deliveries,
    close: async () => {
      if (closed) return;
      closed = true;
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      });
    },
  };
  servers.push(made);
  return made;
}

function connectionTo(
  port: number,
  overrides: Partial<MailServerConnection> = {},
): MailServerConnection {
  return {
    host: "127.0.0.1",
    port,
    security: "none",
    username: USERNAME,
    password: PASSWORD,
    senderAddress: "family@example.com",
    senderName: "The Smiths",
    ...overrides,
  };
}

/** A sender over settings that answer the given mail server, and the log lines it wrote. */
function sender(connection: MailServerConnection | null): {
  sender: SmtpMailSender;
  warnings: string[];
} {
  const warnings: string[] = [];
  const logger = pino(
    { level: "warn" },
    {
      write: (line: string) => {
        warnings.push(line);
      },
    },
  );
  return {
    sender: new SmtpMailSender({
      settings: { isSet: () => connection !== null, connection: () => connection },
      logger,
    }),
    warnings,
  };
}

describe("SmtpMailSender", () => {
  it("sends an email with its text and HTML parts, from the sender's name and address", async () => {
    const server = await smtpServer();
    const { sender: smtp, warnings } = sender(connectionTo(server.port));

    expect(smtp.isSet()).toBe(true);
    expect(await smtp.send(message)).toEqual({ sent: true });

    expect(server.deliveries).toHaveLength(1);
    const [delivery] = server.deliveries;
    expect(delivery?.from).toBe("family@example.com");
    expect(delivery?.to).toEqual(["member@example.org"]);
    const raw = delivery?.raw ?? "";
    expect(raw).toMatch(/^From: "?The Smiths"? <family@example\.com>\r?$/m);
    expect(raw).toMatch(/^To: member@example\.org\r?$/m);
    expect(raw).toMatch(/^Subject: Test email from NotHomeAlone\r?$/m);
    expect(raw).toMatch(/^Content-Type: multipart\/alternative;/m);
    expect(raw).toMatch(/^Content-Type: text\/plain/m);
    expect(raw).toMatch(/^Content-Type: text\/html/m);
    expect(raw).toContain("The plain text part.");
    expect(raw).toContain("<p>The HTML part.</p>");
    expect(warnings).toEqual([]);
  });

  it("sends from the address alone when there is no sender name, and unsigned with no username", async () => {
    const server = await smtpServer();
    const { sender: smtp } = sender(
      connectionTo(server.port, { senderName: null, username: null, password: null }),
    );

    expect(await smtp.send(message)).toEqual({ sent: true });
    expect(server.deliveries[0]?.raw).toMatch(/^From: family@example\.com\r?$/m);
  });

  it("sends nothing while no mail server is set", async () => {
    const { sender: smtp } = sender(null);

    expect(smtp.isSet()).toBe(false);
    expect(await smtp.send(message)).toEqual({ sent: false, reason: "not-set" });
  });

  it("answers authentication-failed when the mail server refuses the sign-in", async () => {
    const server = await smtpServer();
    const { sender: smtp, warnings } = sender(
      connectionTo(server.port, { password: "wrong password" }),
    );

    expect(await smtp.send(message)).toEqual({
      sent: false,
      reason: "authentication-failed",
    });
    expect(server.deliveries).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('"reason":"authentication-failed"');
    expect(warnings[0]).not.toContain("wrong password");
  });

  it("answers rejected when the mail server refuses the recipient", async () => {
    const server = await smtpServer({
      onRcptTo(_address, _session, callback) {
        callback(new Error("No such user here"));
      },
    });
    const { sender: smtp, warnings } = sender(connectionTo(server.port));

    expect(await smtp.send(message)).toEqual({ sent: false, reason: "rejected" });
    expect(server.deliveries).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('"reason":"rejected"');
    expect(warnings[0]).toContain("No such user here");
    expect(warnings[0]).not.toContain(message.to);
  });

  it("answers connection-failed when nothing listens on the port", async () => {
    const server = await smtpServer();
    await server.close();
    const { sender: smtp } = sender(connectionTo(server.port));

    expect(await smtp.send(message)).toEqual({ sent: false, reason: "connection-failed" });
  });

  it("answers connection-failed when STARTTLS is required and the mail server has none", async () => {
    const server = await smtpServer();
    const { sender: smtp } = sender(connectionTo(server.port, { security: "starttls" }));

    expect(await smtp.send(message)).toEqual({ sent: false, reason: "connection-failed" });
    expect(server.deliveries).toEqual([]);
  });
});

describe("failureOf", () => {
  it.each([
    ["EAUTH", "authentication-failed"],
    ["ENOAUTH", "authentication-failed"],
    ["EENVELOPE", "rejected"],
    ["EMESSAGE", "rejected"],
    ["ECONNECTION", "connection-failed"],
    ["ETIMEDOUT", "connection-failed"],
    ["ETLS", "connection-failed"],
  ])("answers %s as %s", (code, reason) => {
    expect(failureOf(Object.assign(new Error("failed"), { code }))).toBe(reason);
  });

  it("answers connection-failed for an error with no code, or no error at all", () => {
    expect(failureOf(new Error("failed"))).toBe("connection-failed");
    expect(failureOf(undefined)).toBe("connection-failed");
  });
});

describe("mailServerAnswerOf", () => {
  it("keeps the mail server's answer and leaves out the recipient wherever it is named", () => {
    const error = Object.assign(
      new Error("550 5.1.1 <member@example.org>: Recipient address rejected"),
      {
        code: "EENVELOPE",
        command: "RCPT TO",
        responseCode: 550,
        rejected: ["member@example.org"],
      },
    );

    expect(mailServerAnswerOf(error, "member@example.org")).toEqual({
      message: "550 5.1.1 <<recipient>>: Recipient address rejected",
      code: "EENVELOPE",
      command: "RCPT TO",
      responseCode: 550,
    });
  });

  it("answers the text of anything thrown that isn't an error", () => {
    expect(mailServerAnswerOf("refused member@example.org", "member@example.org")).toEqual({
      message: "refused <recipient>",
    });
  });
});
