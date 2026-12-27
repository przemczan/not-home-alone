// Uses an instance as Home Assistant's integration does, with a connection's token only: reads what
// the connection may, follows live events and reads what each names, and checks that the rest is
// refused (docs/integrations/home-assistant.md). Prints one line for each thing checked.
//
//   CONNECTION_TOKEN=<token> node --conditions=@nothomealone/source tools/load/src/home-assistant-check.ts --base-url http://127.0.0.1:8470
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  calendarEvents,
  calendarRoutes,
  chatRoutes,
  everyoneOutEvent,
  integrationSessionActionRoutes,
  integrationSessionRoutes,
  memberGotHomeEvent,
  memberLeftHomeEvent,
  problemTypes,
  shoppingListEvents,
  shoppingListRoutes,
  someoneHomeEvent,
  tasksEvents,
  tasksRoutes,
  whoIsHomeRoutes,
  type LiveEvent,
} from "@nothomealone/contracts";
import { z } from "zod";
import { ApiError, TokenSession, withParameter } from "./api.ts";
import {
  ArgumentsError,
  HOME_ASSISTANT_CHECK_USAGE,
  parseHomeAssistantCheckArguments,
  TOKEN_VARIABLE,
  type HomeAssistantCheckArguments,
} from "./arguments.ts";
import { LiveSocket } from "./live-socket.ts";
import { Recorder } from "./recorder.ts";

const HOME_OR_AWAY_EVENTS = [
  memberGotHomeEvent,
  memberLeftHomeEvent,
  everyoneOutEvent,
  someoneHomeEvent,
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** The ids an event may carry; an event carries no more than ids. */
const eventIdsSchema = z.object({
  eventId: z.string().optional(),
  listId: z.string().optional(),
  taskId: z.string().optional(),
});

/** Where what an event names is read, as docs/integrations/api.md#events-for-connections says. */
function pathToRead(event: LiveEvent): string | undefined {
  if (HOME_OR_AWAY_EVENTS.some(({ type }) => type === event.type)) {
    return whoIsHomeRoutes.getWhoIsHome.path;
  }
  const { eventId, listId, taskId } = eventIdsSchema.parse(event);
  if (eventId !== undefined) {
    return withParameter(calendarRoutes.getCalendarEvent.path, "eventId", eventId);
  }
  if (listId !== undefined) {
    return withParameter(shoppingListRoutes.getShoppingList.path, "listId", listId);
  }
  if (taskId !== undefined) return withParameter(tasksRoutes.getTask.path, "taskId", taskId);
  return undefined;
}

function day(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

function counted(count: number, singular: string, plural = `${singular}s`): string {
  return `${String(count)} ${count === 1 ? singular : plural}`;
}

class HomeAssistantCheck {
  readonly #session: TokenSession;
  readonly #arguments: HomeAssistantCheckArguments;
  readonly #recorder = new Recorder();
  #failures = 0;

  constructor(args: HomeAssistantCheckArguments, token: string) {
    this.#arguments = args;
    this.#session = new TokenSession(args.baseUrl, token);
  }

  /** Runs every check and answers how many failed. */
  async run(): Promise<number> {
    const route = integrationSessionRoutes.getThisConnection;
    // Nothing else can be checked without it, so its error ends the run.
    const connection = await this.#session.call({ ...route, answer: route.responses[200] });
    const views = new Set(
      connection.modules.filter(({ permission }) => permission !== "none").map(({ key }) => key),
    );
    const { abilities } = connection;
    this.#print("ok", "This connection", `${connection.name}, server ${connection.version}`);

    await this.#check("Members", () => this.#readMembers());
    if (views.has("calendar")) await this.#check("Calendar", () => this.#readCalendar());
    else this.#skip("Calendar", "the connection has no view on it");
    if (views.has("shopping-list")) await this.#check("Shopping", () => this.#readShopping());
    else this.#skip("Shopping", "the connection has no view on it");
    if (views.has("tasks")) await this.#check("Tasks", () => this.#readTasks());
    else this.#skip("Tasks", "the connection has no view on it");

    const homeOrAway = whoIsHomeRoutes.getWhoIsHome;
    if (abilities.knowWhoIsHome) await this.#check("Home or away", () => this.#readHomeOrAway());
    else {
      await this.#checkRefused(
        "Home or away without the ability",
        homeOrAway,
        problemTypes.connectionAbilityNeeded,
      );
    }
    await this.#checkRefused("Chat", chatRoutes.listConversations, problemTypes.notForConnections);
    // An id of nothing, so a server that let it through would delete nothing.
    await this.#checkRefused(
      "Deleting a task",
      {
        method: "delete",
        path: withParameter(tasksRoutes.deleteTask.path, "taskId", randomUUID()),
      },
      problemTypes.notForConnections,
    );

    const eventTypes = [
      ...(views.has("calendar") ? calendarEvents : []),
      ...(views.has("shopping-list") ? shoppingListEvents : []),
      ...(views.has("tasks") ? tasksEvents : []),
      ...(abilities.knowWhoIsHome ? HOME_OR_AWAY_EVENTS : []),
    ].map(({ type }) => type);
    await this.#check("Live events", () => this.#follow(eventTypes));
    return this.#failures;
  }

  async #readMembers(): Promise<string> {
    const route = integrationSessionRoutes.listMembersForConnection;
    const { members } = await this.#session.call({ ...route, answer: route.responses[200] });
    return counted(members.length, "member");
  }

  async #readCalendar(): Promise<string> {
    const route = calendarRoutes.listCalendarOccurrences;
    const query = new URLSearchParams({ from: day(Date.now()), to: day(Date.now() + 7 * DAY_MS) });
    const { occurrences } = await this.#session.call({
      ...route,
      path: `${route.path}?${query.toString()}`,
      answer: route.responses[200],
    });
    return `${counted(occurrences.length, "event")} in the next week`;
  }

  async #readShopping(): Promise<string> {
    const route = shoppingListRoutes.listShoppingLists;
    const { lists } = await this.#session.call({ ...route, answer: route.responses[200] });
    const details = await Promise.all(lists.map(({ id }) => this.#session.getList(id)));
    const items = details.reduce((sum, list) => sum + list.items.length, 0);
    return `${counted(lists.length, "list")} with ${counted(items, "item")}`;
  }

  async #readTasks(): Promise<string> {
    const route = tasksRoutes.listTasks;
    const { tasks } = await this.#session.call({
      ...route,
      path: `${route.path}?view=all`,
      answer: route.responses[200],
    });
    return counted(tasks.length, "open task");
  }

  async #readHomeOrAway(): Promise<string> {
    const route = whoIsHomeRoutes.getWhoIsHome;
    const { members, everyoneOut } = await this.#session.call({
      ...route,
      answer: route.responses[200],
    });
    const out = everyoneOut ? "everyone who shares it is out" : "not everyone is out";
    return `${counted(members.length, "member shares", "members share")} it; ${out}`;
  }

  /**
   * Follows live events, losing the connection halfway to catch up as after a network failure, and
   * reads what each event names. What the connection makes itself comes back as events too.
   */
  async #follow(eventTypes: readonly string[]): Promise<string> {
    const seen = new Map<string, number>();
    const reads: Promise<void>[] = [];
    const socket = new LiveSocket({
      session: this.#session,
      recorder: this.#recorder,
      eventTypes,
      onEvent: (event) => {
        seen.set(event.type, (seen.get(event.type) ?? 0) + 1);
        reads.push(this.#check(`  ${event.type}`, () => this.#read(event)));
      },
    });
    await socket.open();
    try {
      const { durationSeconds, notify, createTask } = this.#arguments;
      if (notify) await this.#check("Sending a notification twice", () => this.#notify());
      if (createTask) await this.#check("Making a task twice", () => this.#createTask());
      await sleep((durationSeconds * 1000) / 2);
      socket.drop();
      await sleep((durationSeconds * 1000) / 2);
    } finally {
      socket.close();
    }
    await Promise.all(reads);
    if (this.#recorder.catchUps.replayed === 0) {
      throw new Error("The socket didn't catch up after it lost the connection");
    }
    const total = [...seen.values()].reduce((sum, count) => sum + count, 0);
    const replayed = String(this.#recorder.eventsReplayed);
    return `${counted(total, "event")}, ${replayed} of them after a lost connection`;
  }

  async #read(event: LiveEvent): Promise<string> {
    const path = pathToRead(event);
    if (path === undefined) return "names nothing to read";
    const response = await this.#session.send(path, { method: "GET" });
    await response.arrayBuffer();
    // Deleted or made private since: an integration forgets it.
    if (response.status === 404) return "gone since";
    if (!response.ok) throw new Error(`GET ${path} answered ${String(response.status)}`);
    return "read";
  }

  async #notify(): Promise<string> {
    const route = integrationSessionActionRoutes.sendConnectionNotification;
    await this.#sendTwice(route.path, {
      title: "Connection check",
      text: "Sent twice with one key: you should see it once.",
      memberIds: null,
    });
    return "both answered; each member should see it once";
  }

  async #createTask(): Promise<string> {
    const route = integrationSessionActionRoutes.createConnectionTask;
    const answers = await this.#sendTwice(route.path, { title: "Connection check: delete me" });
    const [first, second] = answers.map((answer) =>
      route.responses[201].parse(JSON.parse(answer) as unknown),
    );
    if (first?.taskId !== second?.taskId) throw new Error("The repeat made a second task");
    return "one task made; a Parent or an admin deletes it";
  }

  /** Sends one request twice with one key, as after an answer that got lost. */
  async #sendTwice(path: string, body: unknown): Promise<readonly string[]> {
    const key = randomUUID();
    const answers: string[] = [];
    for (let time = 0; time < 2; time++) {
      const response = await this.#session.send(path, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": key },
        body: JSON.stringify(body),
      });
      const answer = await response.text();
      if (!response.ok) {
        throw new ApiError(
          response.status,
          `POST ${path} answered ${String(response.status)}: ${answer}`,
        );
      }
      answers.push(answer);
    }
    return answers;
  }

  #checkRefused(
    name: string,
    route: { readonly method: string; readonly path: string },
    problemType: string,
  ): Promise<void> {
    return this.#check(name, async () => {
      const response = await this.#session.send(route.path, { method: route.method.toUpperCase() });
      const answer = await response.text();
      if (response.status !== 403 || !answer.includes(problemType)) {
        throw new Error(`Not refused as ${problemType}: ${String(response.status)} ${answer}`);
      }
      return "refused, as it should be";
    });
  }

  async #check(name: string, check: () => Promise<string>): Promise<void> {
    try {
      this.#print("ok", name, await check());
    } catch (error) {
      this.#failures++;
      this.#print("FAILED", name, error instanceof Error ? error.message : String(error));
    }
  }

  #skip(name: string, why: string): void {
    this.#print("skipped", name, why);
  }

  #print(result: "ok" | "FAILED" | "skipped", name: string, detail: string): void {
    process.stdout.write(`${result.padEnd(7)}  ${name}: ${detail}\n`);
  }
}

try {
  const args = parseHomeAssistantCheckArguments(process.argv.slice(2));
  const token = process.env[TOKEN_VARIABLE];
  if (!token) throw new ArgumentsError(`Set ${TOKEN_VARIABLE} to the connection's token.`);
  const failures = await new HomeAssistantCheck(args, token).run();
  if (failures > 0) {
    process.stdout.write(`${counted(failures, "check")} failed\n`);
    process.exitCode = 1;
  }
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  if (error instanceof ArgumentsError) process.stderr.write(`\n${HOME_ASSISTANT_CHECK_USAGE}\n`);
  process.exitCode = 1;
}
