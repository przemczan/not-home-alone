import type { Readable } from "node:stream";
import { AvatarUnusable, type AvatarRefusal } from "../domain/errors.ts";
import type { Member } from "../domain/member.ts";
import { mayManageProfile } from "../domain/profile.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { AvatarFiles, AvatarSourceFile } from "../ports/avatar-files.ts";
import {
  AVATAR_MAX_PIXELS,
  UnreadableImage,
  type AvatarProcessor,
} from "../ports/avatar-processor.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { MembersChangedPublisher } from "../ports/members-changed-publisher.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { memberToManage, type Actor } from "./actor.ts";

/**
 * The media types an avatar is made from. HEIC isn't one: libvips' prebuilt binaries can't read
 * it, so an iPhone's photo comes as the JPEG the browser's picker makes of it.
 */
const SOURCE_MEDIA_TYPES: ReadonlySet<string> = new Set(["image/jpeg", "image/png", "image/webp"]);

interface AvatarDependencies {
  readonly members: MemberRepository;
  readonly files: AvatarFiles;
  readonly transactions: TransactionRunner;
  readonly audit: AuditRecorder;
  readonly membersChanged: MembersChangedPublisher;
}

/**
 * Makes a member's avatar from a photo the caller uploaded
 * (docs/accounts-and-access/decisions/0013-profile-and-avatar.md): their own, or that of a member
 * they manage (0012). Files are written once, so the avatar is a new file, owned by the member it
 * shows; the upload and the old avatar are deleted with the change.
 */
export class SetAvatar {
  readonly #members: MemberRepository;
  readonly #files: AvatarFiles;
  readonly #processor: AvatarProcessor;
  readonly #transactions: TransactionRunner;
  readonly #audit: AuditRecorder;
  readonly #membersChanged: MembersChangedPublisher;

  constructor(dependencies: AvatarDependencies & { readonly processor: AvatarProcessor }) {
    this.#members = dependencies.members;
    this.#files = dependencies.files;
    this.#processor = dependencies.processor;
    this.#transactions = dependencies.transactions;
    this.#audit = dependencies.audit;
    this.#membersChanged = dependencies.membersChanged;
  }

  /** Answers the member with their new avatar; `AvatarUnusable` says why a photo can't be one. */
  async execute(
    actor: Actor,
    memberId: string,
    fileId: string,
    origin: AuditOrigin,
  ): Promise<Member> {
    const target = memberToManage(this.#members, actor, memberId, mayManageProfile);
    const source = this.#ownUpload(actor, fileId);
    await this.#assertUsable(actor.familyId, source);
    const avatarId = await this.#files.storeAvatar(
      actor.familyId,
      target.id,
      await this.#avatarOf(actor.familyId, source),
    );

    let member: Member;
    try {
      member = this.#transactions.run(() => {
        // Read again: the member may have changed, or got another avatar, while the photo was made.
        const current = memberToManage(this.#members, actor, target.id, mayManageProfile);
        this.#members.setAvatarFileId(current.familyId, current.id, avatarId);
        const replaced = [source.id, current.avatarFileId].filter(
          (id): id is string => id !== null && id !== avatarId,
        );
        this.#files.deleteInTransaction(current.familyId, replaced);
        this.#audit.record({
          type: "member.avatar-changed",
          details: { change: "set" },
          actor: { kind: "member", memberId: actor.memberId },
          targetMemberId: current.id,
          outcome: "succeeded",
          origin,
        });
        return { ...current, avatarFileId: avatarId };
      });
    } catch (error) {
      this.#files.delete(actor.familyId, avatarId);
      throw error;
    }
    this.#membersChanged.membersChanged(member.familyId);
    await this.#files.unlinkPending();
    return member;
  }

  /**
   * The family's file, if the caller uploaded it: a member's avatar is never another's photo. Nor is
   * an avatar a source: the source is deleted afterwards, which would take that avatar away.
   */
  #ownUpload(actor: Actor, fileId: string): AvatarSourceFile {
    const file = this.#files.find(actor.familyId, fileId);
    if (file?.ownerMemberId !== actor.memberId || this.#members.isAvatar(actor.familyId, fileId)) {
      throw new AvatarUnusable(["not-own-upload"]);
    }
    return file;
  }

  /** Checks the declared type, then what the bytes really are, before decoding them whole. */
  async #assertUsable(familyId: string, source: AvatarSourceFile): Promise<void> {
    if (!SOURCE_MEDIA_TYPES.has(source.mediaType)) throw new AvatarUnusable(["unsupported-type"]);
    const info = await this.#processor.inspect(await this.#open(familyId, source));
    const reasons: AvatarRefusal[] = [];
    if (info === undefined || info.format === "other") reasons.push("unsupported-type");
    if (info !== undefined && info.pixels > AVATAR_MAX_PIXELS) reasons.push("too-many-pixels");
    if (reasons.length > 0) throw new AvatarUnusable(reasons);
  }

  async #avatarOf(familyId: string, source: AvatarSourceFile): Promise<Buffer> {
    try {
      return await this.#processor.process(await this.#open(familyId, source));
    } catch (error) {
      if (error instanceof UnreadableImage) throw new AvatarUnusable(["unsupported-type"]);
      throw error;
    }
  }

  async #open(familyId: string, source: AvatarSourceFile): Promise<Readable> {
    const stream = await this.#files.open(familyId, source.id);
    // Deleted since it was found, as by another request making it an avatar first.
    if (stream === undefined) throw new AvatarUnusable(["not-own-upload"]);
    return stream;
  }
}

/** Removes a member's avatar photo, so their initials show in their colour. */
export class RemoveAvatar {
  readonly #members: MemberRepository;
  readonly #files: AvatarFiles;
  readonly #transactions: TransactionRunner;
  readonly #audit: AuditRecorder;
  readonly #membersChanged: MembersChangedPublisher;

  constructor(dependencies: AvatarDependencies) {
    this.#members = dependencies.members;
    this.#files = dependencies.files;
    this.#transactions = dependencies.transactions;
    this.#audit = dependencies.audit;
    this.#membersChanged = dependencies.membersChanged;
  }

  /** Answers the member without an avatar; one who has none is left as they are. */
  async execute(actor: Actor, memberId: string, origin: AuditOrigin): Promise<Member> {
    const { member, changed } = this.#transactions.run(() => {
      const current = memberToManage(this.#members, actor, memberId, mayManageProfile);
      if (current.avatarFileId === null) return { member: current, changed: false };
      this.#members.setAvatarFileId(current.familyId, current.id, null);
      this.#files.deleteInTransaction(current.familyId, [current.avatarFileId]);
      this.#audit.record({
        type: "member.avatar-changed",
        details: { change: "removed" },
        actor: { kind: "member", memberId: actor.memberId },
        targetMemberId: current.id,
        outcome: "succeeded",
        origin,
      });
      return { member: { ...current, avatarFileId: null }, changed: true };
    });
    if (changed) this.#membersChanged.membersChanged(member.familyId);
    await this.#files.unlinkPending();
    return member;
  }
}
