import { randomInt, randomUUID } from "node:crypto";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { apiHeaders, firstAdmin, ORIGIN, type Credentials } from "./instance.ts";

export interface FamilyMember {
  readonly role: "parent" | "child";
  /**
   * The instance's first admin. Other Parents may be marked admin too (e2e/members.spec.ts does),
   * but only the first admin's credentials are kept, so that is the admin a family starts from.
   */
  readonly isAdmin?: boolean;
}

/**
 * One signed-in page per member asked for, each in a browser context of its own. The first admin
 * adds every other member through the API, and each sets a password with their set-up link, which
 * signs them in. Needs the journey project, which makes the first admin, to have run.
 */
export async function signedInFamily<const Members extends readonly FamilyMember[]>(
  browser: Browser,
  members: Members,
): Promise<{ readonly [Index in keyof Members]: Page }>;
export async function signedInFamily(
  browser: Browser,
  members: readonly FamilyMember[],
): Promise<readonly Page[]> {
  const admin = await signedInAdmin(browser);
  try {
    const pages: Page[] = [];
    for (const member of members) {
      if (member.isAdmin === true && member.role !== "parent") {
        throw new Error("Only a Parent may be an admin");
      }
      const context =
        member.isAdmin === true
          ? await signedInAdmin(browser)
          : (await addMember(browser, admin, member.role)).context;
      pages.push(await context.newPage());
    }
    return pages;
  } finally {
    await admin.close();
  }
}

/**
 * A browser context of its own, as another device at another address would be. The server trusts
 * the address its loopback proxy forwards, as it does behind the admin's proxy, so each device's
 * set-up links, invitations and failed sign-ins count against its own per-address limit: the whole
 * suite, from one machine, makes more of them in a minute than one household's address may.
 */
export async function newDevice(browser: Browser): Promise<BrowserContext> {
  const address = `10.${String(randomInt(256))}.${String(randomInt(256))}.${String(randomInt(1, 255))}`;
  return browser.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { "x-forwarded-for": address } });
}

/** A member added by the first admin, signed in, with the username and password they chose. */
export async function signedInMember(
  browser: Browser,
  role: FamilyMember["role"],
): Promise<{ readonly page: Page; readonly credentials: Credentials }> {
  const admin = await signedInAdmin(browser);
  try {
    const { context, credentials } = await addMember(browser, admin, role);
    return { page: await context.newPage(), credentials };
  } finally {
    await admin.close();
  }
}

async function signedInAdmin(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL: ORIGIN });
  const response = await context.request.post("/api/v1/session", {
    headers: apiHeaders,
    data: firstAdmin(),
  });
  expect(response.status(), "signing the first admin in").toBe(200);
  return context;
}

async function addMember(
  browser: Browser,
  admin: BrowserContext,
  role: FamilyMember["role"],
): Promise<{ readonly context: BrowserContext; readonly credentials: Credentials }> {
  const username = `${role}-${randomUUID().slice(0, 8)}`;
  const password = `e2e ${randomUUID()}`;
  const added = await admin.request.post("/api/v1/members", {
    headers: apiHeaders,
    data: { username, displayName: username, role },
  });
  expect(added.status(), "adding a member").toBe(201);
  const answer: unknown = await added.json();
  const setupLink = setupLinkOf(answer);

  const context = await newDevice(browser);
  const setup = await context.request.post("/api/v1/setup", {
    headers: apiHeaders,
    data: { token: new URL(setupLink).hash.slice(1), password },
  });
  expect(setup.status(), "setting the member's password").toBe(200);
  return { context, credentials: { username, password } };
}

/** The set-up link in an added member's answer. */
function setupLinkOf(answer: unknown): string {
  if (
    typeof answer === "object" &&
    answer !== null &&
    "setupLink" in answer &&
    typeof answer.setupLink === "object" &&
    answer.setupLink !== null &&
    "url" in answer.setupLink &&
    typeof answer.setupLink.url === "string"
  ) {
    return answer.setupLink.url;
  }
  throw new Error("The added member's answer has no set-up link");
}
