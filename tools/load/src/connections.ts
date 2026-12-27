// Everything a family may connect (docs/integrations/spec.md#connections), at once: apps such as
// Home Assistant on live updates, assistants, as many webhooks as there may be, and an AI provider
// for "Just say it". The other sides are the tool's own stand-ins, so nothing leaves this machine.
import { setTimeout as sleep } from "node:timers/promises";
import {
  aiProviderRoutes,
  assistantSettingsRoutes,
  connectionsRoutes,
  justSayItRoutes,
  MAX_WEBHOOKS,
  webhooksRoutes,
  type AssistantModule,
} from "@nothomealone/contracts";
import { TokenSession, withParameter, type ApiSession } from "./api.ts";
import type { ProfileName } from "./arguments.ts";
import { Assistant } from "./assistant.ts";
import { LiveSocket, SHOPPING_LIST_EVENT_TYPES, shoppingListIdsIn } from "./live-socket.ts";
import { actUntil } from "./load.ts";
import {
  errorReason,
  percentiles,
  Recorder,
  type LoadReport,
  type Percentiles,
} from "./recorder.ts";
import { signedIn, type Credentials, type Family } from "./seed.ts";
import {
  STAND_IN_MODEL,
  StandInProvider,
  WebhookReceiver,
  type ReceivedWebhooks,
} from "./stand-ins.ts";
import { pick } from "./stats.ts";

const APPS = 3;

/** An app reads a list once for the events of this long, as Home Assistant's coordinator does. */
const APP_REFETCH_AFTER_MS = 1000;

const ASSISTANT_MODULES: readonly AssistantModule[] = ["calendar", "tasks", "shopping-list"];

/** Members who type sentences, in turn: each may send 30 an hour. */
const SENTENCE_WRITERS = 6;

/** What everything the tool connects is named, so a later run can end what a stopped one left. */
const NAME_PREFIX = "Load tool";

/** The live events of the load that the webhooks choose: an item added, and one bought. */
const WEBHOOK_EVENT_TYPES: ReadonlySet<string> = new Set([
  "shopping-list.item-added",
  "shopping-list.item-ticked",
]);

const BACKLOG_EVERY_MS = 1000;
const DELIVERIES_PATIENCE_MS = 5 * 60 * 1000;

/** How often the connections are used beside a profile's members, in mean seconds. */
interface Pace {
  readonly assistantIntervalSeconds: number;
  readonly sentenceIntervalSeconds: number;
}

const paces: Readonly<Record<ProfileName, Pace>> = {
  family: { assistantIntervalSeconds: 10, sentenceIntervalSeconds: 60 },
  stress: { assistantIntervalSeconds: 1, sentenceIntervalSeconds: 10 },
};

/** Counts one kind of call. */
class Calls {
  #errors = 0;
  readonly #milliseconds: number[] = [];
  readonly #errorReasons = new Map<string, number>();

  async time(call: () => Promise<unknown>): Promise<void> {
    const startedAt = performance.now();
    try {
      await call();
      this.#milliseconds.push(performance.now() - startedAt);
    } catch (error) {
      this.#errors++;
      const reason = errorReason(error);
      this.#errorReasons.set(reason, (this.#errorReasons.get(reason) ?? 0) + 1);
    }
  }

  report(): CallsReport {
    return {
      answered: this.#milliseconds.length,
      errors: this.#errors,
      errorReasons: Object.fromEntries(this.#errorReasons),
      milliseconds: percentiles(this.#milliseconds),
    };
  }
}

export interface CallsReport {
  readonly answered: number;
  readonly errors: number;
  readonly errorReasons: Readonly<Record<string, number>>;
  readonly milliseconds: Percentiles;
}

/** What the connections did beside one load. */
export interface ConnectionsUse {
  /** Each assistant's calls of the MCP server's actions. */
  readonly assistants: CallsReport;
  readonly sentences: CallsReport;
  /** The most events that waited for the slowest webhook at once. */
  readonly mostWebhookEventsWaiting: number;
}

export interface ConnectionsReport {
  readonly apps: LoadReport;
  readonly webhooks: {
    /** The events each webhook should have received, as an app's socket saw them. */
    readonly expectedEvents: number;
    readonly received: readonly ReceivedWebhooks[];
    /** How long after the load every webhook had them all; null when some never came. */
    readonly settledAfterSeconds: number | null;
  };
}

export interface ConnectionsOptions {
  readonly baseUrl: string;
  readonly origin: string;
  readonly family: Family;
  readonly log: (line: string) => void;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export class Connections {
  readonly #options: ConnectionsOptions;
  readonly #receiver = new WebhookReceiver();
  readonly #provider = new StandInProvider();
  readonly #recorder = new Recorder();
  readonly #sockets: LiveSocket[] = [];
  readonly #assistants: Assistant[] = [];
  readonly #sentenceWriters: ApiSession[] = [];
  readonly #connectedAt = performance.now();
  #expectedWebhookEvents = 0;

  private constructor(options: ConnectionsOptions) {
    this.#options = options;
  }

  /** Connects everything, as the family's admin and Parents would. */
  static async connect(options: ConnectionsOptions): Promise<Connections> {
    const connections = new Connections(options);
    try {
      await connections.#connect();
    } catch (error) {
      await connections.end();
      throw error;
    }
    return connections;
  }

  /** Uses the assistants and "Just say it" beside a load of the profile, for as long as it. */
  async use(profile: ProfileName, durationSeconds: number): Promise<ConnectionsUse> {
    const pace = paces[profile];
    const deadline = performance.now() + durationSeconds * 1000;
    const assistantCalls = new Calls();
    const sentences = new Calls();
    let mostWaiting = 0;
    const backlog = setInterval(() => {
      mostWaiting = Math.max(mostWaiting, this.#mostWebhookEventsWaiting());
    }, BACKLOG_EVERY_MS);
    let sentence = 0;
    try {
      await Promise.all([
        ...this.#assistants.map((assistant) =>
          actUntil(deadline, pace.assistantIntervalSeconds, Math.random, () =>
            assistantCalls.time(() => this.#askAssistant(assistant)),
          ),
        ),
        actUntil(deadline, pace.sentenceIntervalSeconds, Math.random, async () => {
          const writer = this.#sentenceWriters[sentence++ % this.#sentenceWriters.length];
          if (writer !== undefined) await sentences.time(() => suggest(writer));
        }),
        sleep(durationSeconds * 1000),
      ]);
    } finally {
      clearInterval(backlog);
    }
    return {
      assistants: assistantCalls.report(),
      sentences: sentences.report(),
      mostWebhookEventsWaiting: mostWaiting,
    };
  }

  /** Waits until every webhook has its events, or for five minutes, and answers what came. */
  async report(): Promise<ConnectionsReport> {
    const startedAt = performance.now();
    while (
      this.#mostWebhookEventsWaiting() > 0 &&
      performance.now() - startedAt < DELIVERIES_PATIENCE_MS
    ) {
      await sleep(BACKLOG_EVERY_MS);
    }
    const settled = this.#mostWebhookEventsWaiting() <= 0;
    return {
      apps: this.#recorder.report((performance.now() - this.#connectedAt) / 1000),
      webhooks: {
        expectedEvents: this.#expectedWebhookEvents,
        received: this.#receiver.received(),
        settledAfterSeconds: settled ? (performance.now() - startedAt) / 1000 : null,
      },
    };
  }

  /** Ends every connection the tool made, on the instance too, and its stand-ins. */
  async end(): Promise<void> {
    for (const socket of this.#sockets) socket.close();
    try {
      // Signed in again, as ending one needs a recent sign-in.
      await endLeftOver(await this.#signIn(this.#options.family.admin));
    } finally {
      await Promise.all([this.#receiver.close(), this.#provider.close()]);
    }
  }

  async #connect(): Promise<void> {
    const { family, log } = this.#options;
    log("Connecting everything: apps, assistants, webhooks and an AI provider");
    await Promise.all([this.#receiver.start(), this.#provider.start()]);
    const admin = await this.#signIn(family.admin);
    await endLeftOver(admin);
    await this.#connectWebhooks(admin);
    await this.#connectAssistants(admin);
    await this.#connectProvider(admin);
    // Last, as what connecting the others tells members would count as events the apps missed.
    await this.#connectApps(admin);
  }

  async #connectApps(admin: ApiSession): Promise<void> {
    const route = connectionsRoutes.createIntegrationSession;
    for (let index = 0; index < APPS; index++) {
      const { token } = await admin.call({
        ...route,
        answer: route.responses[201],
        body: { name: `${NAME_PREFIX} app ${String(index + 1)}` },
      });
      const session = new TokenSession(this.#options.baseUrl, token);
      const toRefetch = new Set<string>();
      const socket = new LiveSocket({
        session,
        recorder: this.#recorder,
        eventTypes: SHOPPING_LIST_EVENT_TYPES,
        onEvent: (event) => {
          if (index === 0 && WEBHOOK_EVENT_TYPES.has(event.type)) this.#expectedWebhookEvents++;
          const listId = shoppingListIdsIn(event)?.listId;
          if (listId === undefined || toRefetch.has(listId)) return;
          toRefetch.add(listId);
          setTimeout(() => {
            toRefetch.delete(listId);
            void this.#refetch(session, listId);
          }, APP_REFETCH_AFTER_MS);
        },
      });
      await socket.open();
      this.#sockets.push(socket);
    }
  }

  async #refetch(session: ApiSession, listId: string): Promise<void> {
    this.#recorder.refetches++;
    try {
      await session.getList(listId);
    } catch (error) {
      this.#recorder.recordRefetchError(error);
    }
  }

  async #connectAssistants(admin: ApiSession): Promise<void> {
    const route = assistantSettingsRoutes.changeAssistantSettings;
    await admin.call({
      ...route,
      answer: route.responses[200],
      body: { allowed: true, modules: ASSISTANT_MODULES },
    });
    const parents = this.#options.family.members.filter(({ role }) => role === "parent");
    const members = [admin, ...(await Promise.all(parents.map((parent) => this.#signIn(parent))))];
    for (const [index, member] of members.entries()) {
      const name = `${NAME_PREFIX} assistant ${String(index + 1)}`;
      this.#assistants.push(await Assistant.connect(member, name, ASSISTANT_MODULES));
    }
  }

  async #connectWebhooks(admin: ApiSession): Promise<void> {
    const route = webhooksRoutes.createWebhook;
    for (let index = 1; index <= MAX_WEBHOOKS; index++) {
      const path = `/webhook-${String(index)}`;
      const { secret } = await admin.call({
        ...route,
        answer: route.responses[201],
        body: {
          name: `${NAME_PREFIX} webhook ${String(index)}`,
          address: this.#receiver.addressOf(path),
          inHomeNetwork: true,
          events: ["shopping-item-added", "shopping-item-bought"],
        },
      });
      this.#receiver.receive(path, secret);
    }
  }

  async #connectProvider(admin: ApiSession): Promise<void> {
    const connection = {
      kind: "openai-compatible",
      address: this.#provider.address,
      homeNetwork: true,
      model: STAND_IN_MODEL,
    };
    const test = aiProviderRoutes.testAiProvider;
    const { passed } = await admin.call({
      ...test,
      answer: test.responses[200],
      body: connection,
    });
    if (!passed) throw new Error("The stand-in AI provider didn't pass its test");
    const change = aiProviderRoutes.changeAiProvider;
    await admin.call({
      ...change,
      answer: change.responses[200],
      body: {
        ...connection,
        on: true,
        modules: ["calendar", "shopping-list", "tasks"],
        childrenMayUse: true,
      },
    });
    for (const writer of this.#options.family.members.slice(0, SENTENCE_WRITERS)) {
      this.#sentenceWriters.push(await this.#signIn(writer));
    }
  }

  /**
   * One question, as a member asks theirs: it reads far more than it adds. It adds only shopping
   * items, since an event the load's sockets don't ask for would count as one they missed.
   */
  async #askAssistant(assistant: Assistant): Promise<void> {
    const questions = [
      () => assistant.callAction("list_shopping", {}),
      () => assistant.callAction("list_tasks", {}),
      () => assistant.callAction("list_events", { from: today(), to: today() }),
      () => assistant.callAction("find", { words: "item" }),
      () =>
        assistant.callAction("add_shopping_items", {
          listId: pick(this.#options.family.listIds, Math.random),
          items: [{ name: "Added by an assistant" }],
        }),
    ];
    await pick(questions, Math.random)?.();
  }

  #mostWebhookEventsWaiting(): number {
    const received = this.#receiver.received().map(({ events }) => events);
    return this.#expectedWebhookEvents - Math.min(...received, this.#expectedWebhookEvents);
  }

  #signIn(credentials: Credentials): Promise<ApiSession> {
    return signedIn(credentials, this.#options.baseUrl, this.#options.origin);
  }
}

async function suggest(writer: ApiSession): Promise<void> {
  const route = justSayItRoutes.suggestFromSentence;
  await writer.call({
    ...route,
    answer: route.responses[200],
    body: {
      sentence: "dentist Friday at 5, buy milk",
      sentTo: { receiver: "home-network", host: null },
    },
  });
}

function isOurs({ name }: { readonly name: string }): boolean {
  return name.startsWith(NAME_PREFIX);
}

/** Ends everything the tool has connected on the instance; what the family connected stays. */
async function endLeftOver(admin: ApiSession): Promise<void> {
  const { listConnections, endConnection } = connectionsRoutes;
  const { connections } = await admin.call({
    ...listConnections,
    answer: listConnections.responses[200],
  });
  for (const { id } of connections.filter(isOurs)) {
    await admin.delete(withParameter(endConnection.path, "connectionId", id));
  }

  const { listWebhooks, endWebhook } = webhooksRoutes;
  const { webhooks } = await admin.call({ ...listWebhooks, answer: listWebhooks.responses[200] });
  for (const { id } of webhooks.filter(isOurs)) {
    await admin.delete(withParameter(endWebhook.path, "webhookId", id));
  }

  const { getAiProvider, removeAiProvider } = aiProviderRoutes;
  const { provider } = await admin.call({ ...getAiProvider, answer: getAiProvider.responses[200] });
  if (provider?.model === STAND_IN_MODEL) await admin.delete(removeAiProvider.path);
}
