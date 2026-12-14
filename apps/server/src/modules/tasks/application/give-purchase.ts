import { PurchaseAlreadyDecided } from "../domain/errors.ts";
import { givePurchase, type Purchase } from "../domain/reward-purchase.ts";
import { mayDecidePurchase } from "../domain/task-permissions.ts";
import type { Actor } from "./actor.ts";
import { visiblePurchase } from "./visible-purchase.ts";
import { requireAllowed } from "./visible-task.ts";
import type { TaskWriting } from "./writing.ts";

/**
 * A Parent marks a waiting purchase given (docs/tasks/spec.md, Rewards): its buyer is told, and the
 * Parents' notifications that it waits are taken back. A purchase whose reward was deleted or
 * changed since is given all the same, with the name and cost it was bought at.
 */
export class GivePurchase {
  readonly #writing: TaskWriting;

  constructor(writing: TaskWriting) {
    this.#writing = writing;
  }

  /**
   * Throws `PurchaseNotFound` for a purchase the actor doesn't see, `TaskActionNotAllowed` for a
   * Child, and `PurchaseAlreadyDecided` for one given or turned down already, such as by another
   * Parent first.
   */
  async execute(actor: Actor, purchaseId: string): Promise<Purchase> {
    const { rewards, transactions, changes, notifications, clock } = this.#writing;
    const purchase = transactions.run(() => {
      const found = visiblePurchase(rewards, actor, purchaseId);
      requireAllowed(mayDecidePurchase(actor));
      const at = clock.now();
      const given = givePurchase(found, actor.memberId, at);
      // Guards the rule in SQL too: only a purchase still waiting is decided.
      if (!rewards.decidePurchase(actor.familyId, given.id, "given", { by: actor.memberId, at })) {
        throw new PurchaseAlreadyDecided();
      }
      return given;
    });
    changes.purchaseChanged(purchase.id, purchase.memberId);
    if (purchase.memberId !== actor.memberId) await notifications.purchaseGiven(purchase);
    notifications.purchaseWaitingTakenBack(purchase.id);
    return purchase;
  }
}
