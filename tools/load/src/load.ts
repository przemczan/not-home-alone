// A family using the shopping list: each member signs in, keeps screens open on live updates, and
// now and then adds an item or ticks or unticks one; every screen refetches the list an event names.
import { setTimeout as sleep } from "node:timers/promises";
import type { ShoppingItem, ShoppingListDetails } from "@nothomealone/contracts";
import type { ApiSession } from "./api.ts";
import type { LoadProfile } from "./arguments.ts";
import { LiveSocket, SHOPPING_LIST_EVENT_TYPES, shoppingListIdsIn } from "./live-socket.ts";
import { eventKey, Recorder, type LoadReport } from "./recorder.ts";
import { signedIn, type Credentials, type Family } from "./seed.ts";
import { chooseAction, fellBehind, jitteredDelaySeconds, pick, type Random } from "./stats.ts";

export interface LoadRun {
  readonly baseUrl: string;
  readonly origin: string;
  readonly family: Family;
  readonly profile: LoadProfile;
  readonly durationSeconds: number;
  readonly idleSockets: number;
  readonly log: (line: string) => void;
  readonly random?: Random;
}

export interface LoadResult extends LoadReport {
  readonly profile: LoadProfile;
  readonly idleSockets: number;
  readonly sockets: number;
  /** The writes per second the profile asks for, to compare with what was reached. */
  readonly targetWritesPerSecond: number;
}

/** How long the run waits after its last write for that write's events. */
const SETTLE_MS = 2000;
const PROGRESS_EVERY_MS = 30_000;

/** A signed-in member and the lists as their screens last fetched them. */
class Member {
  readonly session: ApiSession;
  readonly credentials: Credentials;
  readonly lists = new Map<string, ShoppingListDetails>();
  #added = 0;

  constructor(session: ApiSession, credentials: Credentials) {
    this.session = session;
    this.credentials = credentials;
  }

  nextItemName(): string {
    this.#added++;
    return `${this.credentials.username} item ${String(this.#added)}`;
  }
}

function signIn(run: LoadRun, credentials: Credentials): Promise<ApiSession> {
  return signedIn(credentials, run.baseUrl, run.origin);
}

/** Refetches a list on one of the member's screens, each a device with a session of its own. */
async function refetch(
  screen: ApiSession,
  member: Member,
  listId: string,
  recorder: Recorder,
): Promise<void> {
  recorder.refetches++;
  try {
    member.lists.set(listId, await screen.getList(listId));
  } catch (error) {
    recorder.recordRefetchError(error);
  }
}

/** One action by the member on a random list, recorded with the event it should cause. */
async function act(
  member: Member,
  seededItems: number,
  recorder: Recorder,
  random: Random,
): Promise<void> {
  const details = pick([...member.lists.values()], random);
  if (details === undefined) return;
  const open = details.items.filter((item) => item.boughtAt === null);
  const bought = details.items.filter((item) => item.boughtAt !== null);
  const action = chooseAction({ open: open.length, bought: bought.length }, seededItems, random);
  const startedAt = performance.now();
  try {
    let item: ShoppingItem;
    let eventType: string;
    if (action === "add") {
      item = await member.session.addItem(details.list.id, member.nextItemName());
      eventType = "shopping-list.item-added";
    } else {
      const target = pick(action === "tick" ? open : bought, random);
      if (target === undefined) return;
      eventType = action === "tick" ? "shopping-list.item-ticked" : "shopping-list.item-unticked";
      recorder.recordWriteStarted(eventKey(eventType, target.id), startedAt);
      item =
        action === "tick"
          ? await member.session.tickItem(target.id)
          : await member.session.untickItem(target.id);
    }
    recorder.recordWrite(eventKey(eventType, item.id), startedAt, performance.now());
  } catch (error) {
    recorder.recordWriteError(error);
  }
}

/** Acts again and again until the deadline, `intervalSeconds` apart on average. */
export async function actUntil(
  deadline: number,
  intervalSeconds: number,
  random: Random,
  action: () => Promise<void>,
): Promise<void> {
  for (;;) {
    const waitMs = jitteredDelaySeconds(intervalSeconds, random) * 1000;
    if (performance.now() + waitMs >= deadline) return;
    await sleep(waitMs);
    await action();
  }
}

/** Runs the load for its duration and answers what it did and saw. */
export async function runLoad(run: LoadRun): Promise<LoadResult> {
  const random = run.random ?? Math.random;
  const { profile, family } = run;
  if (family.members.length < profile.members) {
    throw new Error(
      `The family has ${String(family.members.length)} members, fewer than the ${String(profile.members)} asked`,
    );
  }
  const recorder = new Recorder();
  const sockets: LiveSocket[] = [];
  const listIds = family.listIds.slice(0, profile.lists);

  try {
    run.log(`Signing in ${String(profile.members)} members`);
    const members: Member[] = [];
    for (const credentials of family.members.slice(0, profile.members)) {
      const member = new Member(await signIn(run, credentials), credentials);
      for (const listId of listIds) await refetch(member.session, member, listId, recorder);
      members.push(member);
    }

    run.log(
      `Opening ${String(profile.members * profile.socketsPerMember)} member sockets and ${String(run.idleSockets)} idle ones`,
    );
    for (const member of members) {
      for (let index = 0; index < profile.socketsPerMember; index++) {
        const screen = index === 0 ? member.session : await signIn(run, member.credentials);
        const socket = new LiveSocket({
          session: screen,
          recorder,
          eventTypes: SHOPPING_LIST_EVENT_TYPES,
          onEvent: (event) => {
            const listId = shoppingListIdsIn(event)?.listId;
            if (listId !== undefined && listIds.includes(listId)) {
              void refetch(screen, member, listId, recorder);
            }
          },
        });
        await socket.open();
        sockets.push(socket);
      }
    }
    if (run.idleSockets > 0) {
      const admin = await signIn(run, family.admin);
      for (let index = 0; index < run.idleSockets; index++) {
        const socket = new LiveSocket({
          session: admin,
          recorder,
          eventTypes: SHOPPING_LIST_EVENT_TYPES,
          onEvent: () => undefined,
        });
        await socket.open();
        sockets.push(socket);
      }
    }

    run.log(`Running for ${String(run.durationSeconds)} s`);
    const startedAt = performance.now();
    const deadline = startedAt + run.durationSeconds * 1000;
    const progress = setInterval(() => {
      run.log(
        `${String(Math.round((performance.now() - startedAt) / 1000))} s: ${String(recorder.writes)} writes, ${String(recorder.eventsReceived)} events, ${String(recorder.eventsMissed)} missed, ${String(recorder.reconnects)} reconnects`,
      );
    }, PROGRESS_EVERY_MS);
    try {
      await Promise.all([
        ...members.map((member) =>
          actUntil(deadline, profile.actionIntervalSeconds, random, () =>
            act(member, profile.itemsPerList, recorder, random),
          ),
        ),
        sleep(Math.max(0, deadline - performance.now())),
      ]);
      await sleep(SETTLE_MS);
    } finally {
      clearInterval(progress);
    }

    const report = recorder.report(run.durationSeconds);
    const targetWritesPerSecond =
      profile.members === 0 ? 0 : profile.members / profile.actionIntervalSeconds;
    if (fellBehind(report.writesPerSecond, targetWritesPerSecond)) {
      run.log(
        `Fell behind: ${report.writesPerSecond.toFixed(2)} of ${targetWritesPerSecond.toFixed(2)} writes/s; the server was too slow for this load, or held it back with a rate limit`,
      );
    }
    return {
      ...report,
      profile,
      idleSockets: run.idleSockets,
      sockets: sockets.length,
      targetWritesPerSecond,
    };
  } finally {
    for (const socket of sockets) socket.close();
  }
}
