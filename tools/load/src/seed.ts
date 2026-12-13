// Seeds a family on an instance through its public API alone: the first admin from the set-up link
// the server's `setup-link` command prints, with the authenticator app an admin must have, members the admin adds (Task 3's flow), each setting
// their password from their own link, and shared lists with items (Task 6's routes).
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { roleSchema, type Role } from "@nothomealone/contracts";
import { z } from "zod";
import { ApiSession, setupTokenOf } from "./api.ts";
import { authenticatorApp } from "./totp.ts";

const credentialsSchema = z.object({
  username: z.string(),
  password: z.string(),
  /** The admin's authenticator app's setup key, from which the tool works out their codes. */
  setupKey: z.string().optional(),
});

/** What was seeded, kept between runs so later runs sign in rather than seed again. */
const familySchema = z.object({
  baseUrl: z.string(),
  admin: credentialsSchema,
  members: z.array(credentialsSchema.extend({ role: roleSchema })),
  listIds: z.array(z.string()),
});

export type Credentials = z.infer<typeof credentialsSchema>;
export type Family = z.infer<typeof familySchema>;
type SeededMember = Family["members"][number];

export interface FamilyNeeds {
  readonly baseUrl: string;
  readonly origin: string;
  readonly members: number;
  readonly lists: number;
  readonly itemsPerList: number;
  readonly setupLink: string | undefined;
  readonly familyFile: string;
}

/** The first two members added are Parents, as in a family; the rest are Children. */
const PARENTS = 2;

function newPassword(): string {
  return randomBytes(18).toString("base64url");
}

async function readFamily(path: string): Promise<Family | undefined> {
  if (!existsSync(path)) return undefined;
  const json: unknown = JSON.parse(await readFile(path, "utf8"));
  return familySchema.parse(json);
}

async function saveFamily(path: string, family: Family): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(family, null, 2)}\n`, { mode: 0o600 });
}

async function seedAdmin(needs: FamilyNeeds): Promise<Family> {
  if (needs.setupLink === undefined) {
    throw new Error(
      `${needs.familyFile} doesn't exist: give --setup-link with the first admin's set-up link to seed the instance`,
    );
  }
  const token = setupTokenOf(needs.setupLink);
  const session = new ApiSession(needs.baseUrl, needs.origin);
  const details = await session.inspectSetupLink(token);
  if (details.purpose !== "first-admin") {
    throw new Error(`${needs.setupLink} is not the first admin's set-up link`);
  }
  // The first admin adds an authenticator app at set-up: its setup key is kept to sign in with.
  const enrolment = await session.startSetupSecondFactor(token);
  const { code } = await authenticatorApp(enrolment.setupKey).nextCode();
  const admin = { username: "admin", password: newPassword(), setupKey: enrolment.setupKey };
  await session.completeSetup(token, {
    username: admin.username,
    displayName: "Admin",
    password: admin.password,
    // The family's time zone, which the first admin confirms: the server's own, as set-up offers.
    timeZone: details.serverTimeZone,
    secondFactor: { enrolmentToken: enrolment.enrolmentToken, code },
  });
  return { baseUrl: needs.baseUrl, admin, members: [], listIds: [] };
}

/** Signs a member in: with a code of their authenticator app after the password when they have one. */
export async function signedIn(
  credentials: Credentials,
  baseUrl: string,
  origin: string,
): Promise<ApiSession> {
  const session = new ApiSession(baseUrl, origin);
  const app =
    credentials.setupKey === undefined ? undefined : authenticatorApp(credentials.setupKey);
  await session.signIn(credentials.username, credentials.password, app);
  return session;
}

/** Signs the admin in afresh, which also counts as the recent sign-in adding members needs. */
function adminSession(family: Family, needs: FamilyNeeds): Promise<ApiSession> {
  return signedIn(family.admin, needs.baseUrl, needs.origin);
}

async function addMember(
  admin: ApiSession,
  needs: FamilyNeeds,
  index: number,
): Promise<SeededMember> {
  const number = String(index + 1).padStart(2, "0");
  const role: Role = index < PARENTS ? "parent" : "child";
  const username = `member-${number}`;
  const added = await admin.addMember(
    username,
    `${role === "parent" ? "Parent" : "Child"} ${number}`,
    role,
  );
  const password = newPassword();
  await new ApiSession(needs.baseUrl, needs.origin).completeSetup(
    setupTokenOf(added.setupLink.url),
    { password },
  );
  return { username, password, role };
}

async function addList(admin: ApiSession, number: number, items: number): Promise<string> {
  const list = await admin.createList(`List ${String(number)}`);
  for (let item = 1; item <= items; item++) {
    await admin.addItem(list.id, `Item ${String(number)}.${String(item)}`);
  }
  return list.id;
}

/**
 * The family the load needs, seeding what the family file lacks: the admin on an empty instance,
 * then members and lists up to the numbers asked. Saved after every step, so a failed seed
 * resumes where it stopped.
 */
export async function ensureFamily(
  needs: FamilyNeeds,
  log: (line: string) => void,
): Promise<Family> {
  let family = await readFamily(needs.familyFile);
  if (family !== undefined && family.baseUrl !== needs.baseUrl) {
    throw new Error(
      `${needs.familyFile} was seeded on ${family.baseUrl}, not ${needs.baseUrl}: give another --family-file`,
    );
  }
  if (family === undefined) {
    log("Seeding the first admin");
    family = await seedAdmin(needs);
    await saveFamily(needs.familyFile, family);
  }
  if (family.members.length >= needs.members && family.listIds.length >= needs.lists) {
    return family;
  }

  const admin = await adminSession(family, needs);
  for (let index = family.members.length; index < needs.members; index++) {
    log(`Adding member ${String(index + 1)} of ${String(needs.members)}`);
    family = { ...family, members: [...family.members, await addMember(admin, needs, index)] };
    await saveFamily(needs.familyFile, family);
  }
  for (let index = family.listIds.length; index < needs.lists; index++) {
    log(`Making list ${String(index + 1)} with ${String(needs.itemsPerList)} items`);
    const listId = await addList(admin, index + 1, needs.itemsPerList);
    family = { ...family, listIds: [...family.listIds, listId] };
    await saveFamily(needs.familyFile, family);
  }
  return family;
}
