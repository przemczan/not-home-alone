import type { Logger } from "../logger.ts";
import type { Db } from "../database/open.ts";
import type { NotificationsPlatform } from "../notifications/notifications-platform.ts";
import type { FileStorage } from "../storage/file-storage.ts";
import { UploadRecords } from "../storage/uploads/upload-records.ts";
import type { ModulePermissions } from "./module-permissions.ts";
import type { ModuleRegistry } from "./module-registry.ts";

/** What removing a member's data left for after the commit. */
export interface MemberDataRemoval {
  /** How many of the member's files were recorded for deletion. */
  readonly filesRemoved: number;
  /** Deletes the recorded files from disk and forgets the member; call once the removal commits. */
  afterCommit(): Promise<void>;
}

export interface MemberRemovalDependencies {
  readonly registry: ModuleRegistry;
  /** The connection accounts' transactions run on, so every write here is part of the removal. */
  readonly db: Db;
  readonly files: FileStorage;
  readonly permissions: Pick<ModulePermissions, "deleteForMember" | "forget">;
  readonly notifications: Pick<NotificationsPlatform, "deleteMemberData">;
  readonly logger: Logger;
}

/**
 * Removes a member's data the platform and the modules keep
 * (docs/modules/decisions/0012-removed-member-handler.md): calls every module's member-removed
 * handler, switched off or not, and deletes the member's permissions, uploads and notifications,
 * all in the removal's open transaction. Files go from disk only after it commits.
 */
export class MemberRemoval {
  readonly #registry: ModuleRegistry;
  readonly #db: Db;
  readonly #files: FileStorage;
  readonly #permissions: Pick<ModulePermissions, "deleteForMember" | "forget">;
  readonly #notifications: Pick<NotificationsPlatform, "deleteMemberData">;
  readonly #logger: Logger;

  constructor(dependencies: MemberRemovalDependencies) {
    this.#registry = dependencies.registry;
    this.#db = dependencies.db;
    this.#files = dependencies.files;
    this.#permissions = dependencies.permissions;
    this.#notifications = dependencies.notifications;
    this.#logger = dependencies.logger;
  }

  /** Runs in the removal's open transaction; a handler that throws rolls the removal back. */
  remove(familyId: string, memberId: string): MemberDataRemoval {
    const filesToRemove = this.#registry
      .all()
      .flatMap(
        (module) => module.memberRemoved({ tx: this.#db, familyId, memberId }).filesToRemove,
      );
    this.#permissions.deleteForMember(memberId);
    this.#notifications.deleteMemberData(this.#db, familyId, memberId);
    const incomingToDiscard = new UploadRecords(this.#db, familyId).removeAllOfMember(memberId);
    this.#files.recordDeletions(this.#db, familyId, filesToRemove);
    return {
      filesRemoved: filesToRemove.length,
      afterCommit: () => this.#afterCommit(memberId, incomingToDiscard),
    };
  }

  async #afterCommit(memberId: string, incomingToDiscard: readonly string[]): Promise<void> {
    this.#permissions.forget(memberId);
    await this.#files.unlinkPending();
    for (const incomingId of incomingToDiscard) {
      try {
        await this.#files.discardIncoming(incomingId);
      } catch (error) {
        // The removal stands; the start sweep clears files-incoming/ of anything left.
        this.#logger.warn(
          { err: error, incomingId },
          "Could not discard a removed member's upload",
        );
      }
    }
  }
}
