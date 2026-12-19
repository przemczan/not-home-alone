import { defaultSharingSettings } from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { SharingSettingsRepository } from "../ports/sharing-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";

/** Records that the app showed the caller the one-time notice that their sharing started. */
export class MarkLocationNoticeShown {
  readonly #settings: SharingSettingsRepository;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly settings: SharingSettingsRepository;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
  }) {
    this.#settings = dependencies.settings;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
  }

  /** Keeps the first time it was shown; showing it again changes nothing. */
  execute(actor: Actor): void {
    this.#transactions.run(() => {
      const settings =
        this.#settings.find(actor.familyId, actor.memberId) ??
        defaultSharingSettings(actor.memberId);
      if (settings.noticeShownAt !== null) return;
      this.#settings.save(actor.familyId, { ...settings, noticeShownAt: this.#clock.now() });
    });
  }
}
