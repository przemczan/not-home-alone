import { randomUUID } from "node:crypto";
import type { Logger } from "../../../platform/logger.ts";
import { hasFailedTooLong, nextTryAfter } from "../domain/retries.ts";
import { signatureHeader } from "../domain/signature.ts";
import { WebhookNotFound } from "../domain/errors.ts";
import { wants, type Webhook } from "../domain/webhook.ts";
import type { EventBodies } from "../ports/event-bodies.ts";
import type { Outbox, OutboxEvent, TryFailure, WaitingDelivery } from "../ports/outbox.ts";
import type {
  AdminAlerts,
  Clock,
  ConnectionPlacesChoice,
  ModuleSwitches,
  TransactionRunner,
} from "../ports/surroundings.ts";
import type { WebhookRepository } from "../ports/webhook-repository.ts";
import type { WebhookSecrets } from "../ports/webhook-secrets.ts";
import type { WebhookSender } from "../ports/webhook-sender.ts";

/** To spare a small server; a webhook has one of them at most. */
const MOST_REQUESTS_AT_ONCE = 2;

/** The longest the timer waits, so a clock set forward is noticed soon. */
const LONGEST_WAIT_MS = 60 * 1000;

/** How long nothing is sent after the database failed, instead of trying at once forever. */
const PAUSE_AFTER_ERROR_MS = 60 * 1000;

const GONE = 410;

export interface DeliverEventsDependencies {
  readonly webhooks: WebhookRepository;
  readonly outbox: Outbox;
  readonly bodies: EventBodies;
  readonly secrets: WebhookSecrets;
  readonly sender: WebhookSender;
  readonly transactions: TransactionRunner;
  readonly modules: ModuleSwitches;
  readonly connectionPlaces: Pick<ConnectionPlacesChoice, "mayKnowOf">;
  readonly alerts: AdminAlerts;
  readonly clock: Clock;
  readonly logger: Logger;
  /** The webhooks module's own key, whose event a test is. */
  readonly moduleKey: string;
  readonly familyId: () => string;
  /** From 0 up to 1, to vary the delays. */
  readonly random: () => number;
}

export interface TestResult {
  readonly delivered: boolean;
  readonly status: number | null;
  readonly failure: TryFailure | null;
}

interface AskedTest {
  readonly webhookId: string;
  readonly answer: (result: TestResult) => void;
  readonly refuse: (error: unknown) => void;
}

/** What came of a request; undefined when the server stopped during it. */
type TryOutcome =
  | {
      readonly status: number | null;
      readonly failure: TryFailure | null;
      readonly askedDelayMs: number | null;
    }
  | undefined;

/** A test the stopping server never sent, or didn't wait for. */
const TEST_CUT_SHORT: TestResult = { delivered: false, status: null, failure: "unreachable" };

/**
 * Sends what waits in the outbox, from the server's start to its stop
 * (docs/integrations/webhooks.md#retries-and-giving-up). What waits is always in the database, so a
 * restart goes on from there; only a test is lost with its request.
 */
export class DeliverEvents {
  readonly #dependencies: DeliverEventsDependencies;
  /** The requests running now, by their webhook. */
  readonly #running = new Map<string, Promise<void>>();
  readonly #tests: AskedTest[] = [];
  /** Each webhook's last turn, so one with much to retry never holds up the others. */
  readonly #lastTurns = new Map<string, number>();
  readonly #stopping = new AbortController();
  #turn = 0;
  #isStarted = false;
  #isPaused = false;
  #timer: NodeJS.Timeout | undefined;

  constructor(dependencies: DeliverEventsDependencies) {
    this.#dependencies = dependencies;
  }

  start(): void {
    this.#isStarted = true;
    this.wake();
  }

  /** Resolves once no request runs; what was being sent still waits, its try uncounted. */
  async stop(): Promise<void> {
    this.#stopping.abort();
    clearTimeout(this.#timer);
    for (const { answer } of this.#tests.splice(0)) answer(TEST_CUT_SHORT);
    await Promise.all(this.#running.values());
  }

  /** Sends what is due now, as far as there is room, and sets the timer for the rest. */
  wake(): void {
    if (!this.#isStarted || this.#isStopping) return;
    while (this.#startTest());
    if (this.#isPaused) return;
    clearTimeout(this.#timer);
    try {
      while (this.#startDelivery());
      this.#setTimer();
    } catch (error) {
      this.#pause(error);
    }
  }

  /**
   * Sends the webhook a test once, before whatever waits, and answers how it went. It is kept in the
   * webhook's deliveries, and changes nothing about how the webhook is doing.
   */
  sendTest(webhookId: string): Promise<TestResult> {
    if (this.#isStopping) return Promise.resolve(TEST_CUT_SHORT);
    return new Promise((answer, refuse) => {
      this.#tests.push({ webhookId, answer, refuse });
      this.wake();
    });
  }

  get #isStopping(): boolean {
    return this.#stopping.signal.aborted;
  }

  get #hasRoom(): boolean {
    return this.#running.size < MOST_REQUESTS_AT_ONCE;
  }

  #startTest(): boolean {
    if (!this.#hasRoom) return false;
    const next = this.#tests.findIndex(({ webhookId }) => !this.#running.has(webhookId));
    const [test] = next === -1 ? [] : this.#tests.splice(next, 1);
    if (test === undefined) return false;
    this.#run(test.webhookId, () => this.#sendTest(test).then(test.answer, test.refuse));
    return true;
  }

  /** Starts sending the next event due, or gives it up; false when there is no room or none due. */
  #startDelivery(): boolean {
    const { outbox, clock, familyId } = this.#dependencies;
    if (!this.#hasRoom) return false;
    const now = clock.now();
    const [webhookId] = outbox
      .webhooksWithDue(familyId(), now)
      .filter((id) => !this.#running.has(id))
      .toSorted((one, other) => this.#lastTurnOf(one) - this.#lastTurnOf(other));
    if (webhookId === undefined) return false;
    const delivery = outbox.nextDue(familyId(), webhookId, now);
    if (delivery === undefined) return false;
    const webhook = this.#dependencies.webhooks.find(familyId(), webhookId);
    if (webhook === undefined || !this.#mayStillBeTold(webhook, delivery.event, now)) {
      outbox.giveUp(familyId(), delivery.id, now);
      return true;
    }
    this.#run(webhookId, () => this.#deliver(webhook, delivery));
    return true;
  }

  #lastTurnOf(webhookId: string): number {
    return this.#lastTurns.get(webhookId) ?? 0;
  }

  #run(webhookId: string, work: () => Promise<void>): void {
    this.#turn += 1;
    this.#lastTurns.set(webhookId, this.#turn);
    this.#running.set(
      webhookId,
      work()
        .catch((error: unknown) => {
          this.#pause(error);
        })
        .finally(() => {
          this.#running.delete(webhookId);
          this.wake();
        }),
    );
  }

  /** Asked before every try, as each part may have changed since the event was kept. */
  #mayStillBeTold(webhook: Webhook, event: OutboxEvent, now: Date): boolean {
    const { modules, connectionPlaces } = this.#dependencies;
    return (
      wants(webhook, event.type) &&
      modules.isOn(event.moduleKey) &&
      (event.giveUpAt === null || now <= event.giveUpAt) &&
      (event.about === null ||
        connectionPlaces.mayKnowOf(event.about.memberId, event.about.placeId))
    );
  }

  async #deliver(webhook: Webhook, delivery: WaitingDelivery): Promise<void> {
    const outcome = await this.#try(webhook, delivery.event);
    if (outcome === undefined) return;
    this.#dependencies.transactions.run(() => {
      this.#save(webhook, delivery, outcome);
    });
  }

  #save(tried: Webhook, delivery: WaitingDelivery, outcome: NonNullable<TryOutcome>): void {
    const { webhooks, outbox, clock, random } = this.#dependencies;
    const { familyId } = tried;
    const now = clock.now();
    const result = { at: now, status: outcome.status, failure: outcome.failure };
    const webhook = webhooks.find(familyId, tried.id);
    if (webhook === undefined) return;

    if (isDelivered(outcome.status)) {
      const isSaved = outbox.saveTry(familyId, delivery.id, result, { state: "delivered" });
      if (isSaved && webhook.failingSince !== null) {
        webhooks.save({ ...webhook, failingSince: null });
      }
      return;
    }

    // A new address is neither gone nor failing for what the old one answered.
    const isSameAddress = webhook.address === tried.address;
    const isGone = isSameAddress && outcome.status === GONE;
    const nextTryAt = isGone
      ? undefined
      : nextTryAfter({
          tries: delivery.tries + 1,
          at: now,
          giveUpAt: delivery.event.giveUpAt,
          askedDelayMs: outcome.askedDelayMs,
          random: random(),
        });
    const isSaved = outbox.saveTry(
      familyId,
      delivery.id,
      result,
      nextTryAt === undefined ? { state: "given-up" } : { state: "waiting", nextTryAt },
    );
    if (!isSaved || !isSameAddress) return;
    const failingSince = webhook.failingSince ?? now;
    if (isGone) this.#switchOff({ ...webhook, failingSince }, "gone", now);
    else if (hasFailedTooLong(failingSince, now)) {
      this.#switchOff({ ...webhook, failingSince }, "failing", now);
    } else if (webhook.failingSince === null) webhooks.save({ ...webhook, failingSince });
  }

  #switchOff(webhook: Webhook, reason: "gone" | "failing", now: Date): void {
    const { webhooks, outbox, transactions, alerts } = this.#dependencies;
    webhooks.save({ ...webhook, switchedOffBecause: reason });
    outbox.giveUpWaiting(webhook.familyId, { webhookId: webhook.id }, now);
    transactions.afterCommit(() => {
      alerts.webhookSwitchedOff({ name: webhook.name, reason });
    });
  }

  async #sendTest({ webhookId }: AskedTest): Promise<TestResult> {
    const { webhooks, outbox, bodies, transactions, clock, familyId, moduleKey } =
      this.#dependencies;
    const webhook = webhooks.find(familyId(), webhookId);
    if (webhook === undefined) throw new WebhookNotFound();
    const happenedAt = clock.now();
    const event: OutboxEvent = {
      id: randomUUID(),
      familyId: webhook.familyId,
      ...bodies.ofTest(webhook.familyId, happenedAt),
      moduleKey,
      about: null,
      happenedAt,
      giveUpAt: null,
    };
    const outcome = await this.#try(webhook, event);
    if (outcome === undefined) return TEST_CUT_SHORT;
    const { status, failure } = outcome;
    const delivered = isDelivered(status);
    transactions.run(() => {
      if (webhooks.find(webhook.familyId, webhookId) === undefined) throw new WebhookNotFound();
      outbox.addTest(event, webhookId, { at: clock.now(), status, failure }, delivered);
    });
    return { delivered, status, failure };
  }

  async #try(webhook: Webhook, event: OutboxEvent): Promise<TryOutcome> {
    const { sender, clock } = this.#dependencies;
    const now = clock.now();
    const timestamp = Math.floor(now.getTime() / 1000);
    const secrets = this.#signingSecrets(webhook, now);
    if (secrets.length === 0) {
      return { status: null, failure: "secret-unreadable", askedDelayMs: null };
    }
    const outcome = await sender.send({
      address: webhook.address,
      inHomeNetwork: webhook.inHomeNetwork,
      id: event.id,
      timestamp,
      signature: signatureHeader(secrets, { id: event.id, timestamp, body: event.body }),
      body: event.body,
      signal: this.#stopping.signal,
    });
    if (outcome.kind === "cancelled") return undefined;
    return outcome.kind === "answered"
      ? { status: outcome.status, failure: null, askedDelayMs: outcome.askedDelayMs }
      : { status: null, failure: outcome.failure, askedDelayMs: null };
  }

  /** The secret, then the one it replaced while that is still valid; none when it can't be opened. */
  #signingSecrets(webhook: Webhook, now: Date): readonly string[] {
    const { secrets, logger } = this.#dependencies;
    const { current, previous } = webhook.secrets;
    const secret = secrets.open(current, webhook.id);
    if (secret === undefined) {
      logger.error({ webhookId: webhook.id }, "A webhook's signing secret can't be opened");
      return [];
    }
    const replaced =
      previous !== null && now < previous.until
        ? secrets.open(previous.sealed, webhook.id)
        : undefined;
    return replaced === undefined ? [secret] : [secret, replaced];
  }

  /** None while nothing waits; a running webhook's next event is looked for as its request ends. */
  #setTimer(): void {
    const { outbox, clock, familyId } = this.#dependencies;
    // With no room, the next request to end wakes this again.
    if (!this.#hasRoom) return;
    const next = outbox.nextTryAt(familyId(), [...this.#running.keys()]);
    if (next === undefined) return;
    this.#wakeIn(Math.min(Math.max(next.getTime() - clock.now().getTime(), 0), LONGEST_WAIT_MS));
  }

  #pause(error: unknown): void {
    this.#dependencies.logger.error(
      { err: error },
      "Webhooks couldn't be sent; they are tried again in a minute",
    );
    if (this.#isStopping) return;
    this.#isPaused = true;
    clearTimeout(this.#timer);
    this.#wakeIn(PAUSE_AFTER_ERROR_MS);
  }

  #wakeIn(ms: number): void {
    this.#timer = setTimeout(() => {
      this.#isPaused = false;
      this.wake();
    }, ms);
    this.#timer.unref();
  }
}

function isDelivered(status: number | null): boolean {
  return status !== null && status >= 200 && status < 300;
}
