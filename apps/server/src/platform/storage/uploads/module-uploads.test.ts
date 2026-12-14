import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../test/support/members.ts";
import { uploadThroughTus } from "../../../test-support/uploads.ts";
import { families } from "../../database/schema.ts";
import { UploadClaims, type UploadClaim, type UploadClaimResult } from "./module-uploads.ts";

interface ClaimsFixture {
  readonly family: Family;
  readonly parent: SignedInTestMember;
  readonly child: SignedInTestMember;
  readonly claims: UploadClaims;
  /** Claims in a transaction of its own, as a module's change does. */
  claim(claim: Omit<UploadClaim, "familyId"> & { readonly familyId?: string }): UploadClaimResult;
  /** Uploads a small file through tus as the member; answers its id. */
  upload(member: SignedInTestMember, name?: string): Promise<string>;
}

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

async function claimsFixture(): Promise<ClaimsFixture> {
  const family = await makeFamily();
  cleanups.push(async () => family.close());
  const parent = await family.makeSignedInMember({ role: "parent" });
  const child = await family.makeSignedInMember({ role: "child" });
  const claims = new UploadClaims(family.clock);
  return {
    family,
    parent,
    child,
    claims,
    claim: (claim) =>
      family.database.db.transaction((tx) =>
        claims.claim(tx, { familyId: family.familyId, ...claim }),
      ),
    upload: async (member, name = "plan.pdf") =>
      uploadThroughTus(family.app, member.cookie, {
        name,
        mediaType: "application/pdf",
        content: Buffer.from(`the bytes of ${name}`),
      }),
  };
}

function uploadRowCount(family: Family): number {
  return (
    family.database.sqlite
      .prepare<[], { count: number }>("SELECT count(*) AS count FROM uploads")
      .get()?.count ?? 0
  );
}

describe("UploadClaims", () => {
  it("claims the member's own finished uploads once, answering their files in the order asked", async () => {
    const fixture = await claimsFixture();
    const first = await fixture.upload(fixture.parent, "first.pdf");
    const second = await fixture.upload(fixture.parent, "second.pdf");
    const memberId = fixture.parent.member.id;

    const claimed = fixture.claim({ memberId, fileIds: [second, first] });

    expect(claimed).toEqual({
      claimed: true,
      files: [
        expect.objectContaining({ id: second, name: "second.pdf", mediaType: "application/pdf" }),
        expect.objectContaining({ id: first, name: "first.pdf", ownerMemberId: memberId }),
      ],
    });
    expect(uploadRowCount(fixture.family)).toBe(0);
    expect(fixture.claim({ memberId, fileIds: [first] })).toEqual({
      claimed: false,
      refusedFileIds: [first],
    });
  });

  it("refuses another member's upload, and one claimed in another family", async () => {
    const fixture = await claimsFixture();
    const childs = await fixture.upload(fixture.child);
    const otherFamilyId = randomUUID();
    fixture.family.database.db
      .insert(families)
      .values({ id: otherFamilyId, createdAt: new Date() })
      .run();

    expect(fixture.claim({ memberId: fixture.parent.member.id, fileIds: [childs] })).toEqual({
      claimed: false,
      refusedFileIds: [childs],
    });
    expect(
      fixture.claim({
        familyId: otherFamilyId,
        memberId: fixture.child.member.id,
        fileIds: [childs],
      }),
    ).toEqual({ claimed: false, refusedFileIds: [childs] });
    expect(fixture.claim({ memberId: fixture.child.member.id, fileIds: [childs] })).toMatchObject({
      claimed: true,
    });
  });

  it("refuses a file with no upload, such as an avatar, an expired upload and a deleted file", async () => {
    const fixture = await claimsFixture();
    const { family } = fixture;
    const memberId = fixture.parent.member.id;
    const avatar = await family.files.store(Readable.from([Buffer.from("avatar")]), {
      familyId: family.familyId,
      ownerMemberId: memberId,
      name: "avatar.webp",
      mediaType: "image/webp",
    });
    const deleted = await fixture.upload(fixture.parent, "deleted.pdf");
    family.files.deleteFile(family.familyId, deleted);

    expect(fixture.claim({ memberId, fileIds: [avatar.id, deleted] })).toEqual({
      claimed: false,
      refusedFileIds: [avatar.id, deleted],
    });

    const expiring = await fixture.upload(fixture.parent, "late.pdf");
    family.clock.advance({ minutes: 24 * 60 });
    expect(fixture.claim({ memberId, fileIds: [expiring] })).toEqual({
      claimed: false,
      refusedFileIds: [expiring],
    });
  });

  it("claims all or none: a refused id leaves the usable uploads as they were", async () => {
    const fixture = await claimsFixture();
    const memberId = fixture.parent.member.id;
    const usable = await fixture.upload(fixture.parent);
    const unknown = randomUUID();

    expect(fixture.claim({ memberId, fileIds: [usable, unknown] })).toEqual({
      claimed: false,
      refusedFileIds: [unknown],
    });
    expect(uploadRowCount(fixture.family)).toBe(1);
    expect(fixture.claim({ memberId, fileIds: [usable] })).toMatchObject({ claimed: true });
  });

  it("checks by the claim's rule, claiming nothing", async () => {
    const fixture = await claimsFixture();
    const { family } = fixture;
    const memberId = fixture.parent.member.id;
    const first = await fixture.upload(fixture.parent, "first.pdf");
    const second = await fixture.upload(fixture.parent, "second.pdf");
    const childs = await fixture.upload(fixture.child);
    const check = (fileIds: readonly string[]): UploadClaimResult =>
      fixture.claims.check(family.database.db, { familyId: family.familyId, memberId, fileIds });

    expect(check([second, first])).toEqual({
      claimed: true,
      files: [
        expect.objectContaining({ id: second, name: "second.pdf" }),
        expect.objectContaining({ id: first, name: "first.pdf" }),
      ],
    });
    expect(check([first, childs])).toEqual({ claimed: false, refusedFileIds: [childs] });
    expect(uploadRowCount(family)).toBe(3);

    expect(fixture.claim({ memberId, fileIds: [first] })).toMatchObject({ claimed: true });
    expect(check([first])).toEqual({ claimed: false, refusedFileIds: [first] });
    family.clock.advance({ minutes: 24 * 60 });
    expect(check([second])).toEqual({ claimed: false, refusedFileIds: [second] });
  });

  it("releases a claim whose transaction rolls back", async () => {
    const fixture = await claimsFixture();
    const memberId = fixture.parent.member.id;
    const fileId = await fixture.upload(fixture.parent);

    expect(() =>
      fixture.family.database.db.transaction((tx) => {
        const claimed = fixture.claims.claim(tx, {
          familyId: fixture.family.familyId,
          memberId,
          fileIds: [fileId],
        });
        expect(claimed.claimed).toBe(true);
        throw new Error("The module's change failed");
      }),
    ).toThrow("The module's change failed");

    expect(fixture.claim({ memberId, fileIds: [fileId] })).toMatchObject({ claimed: true });
  });
});
