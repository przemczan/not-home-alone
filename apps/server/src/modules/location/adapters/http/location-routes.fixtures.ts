import {
  LOCATION_MODULE_KEY,
  problemMediaType,
  type NotificationPage,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { expect } from "vitest";
import {
  makeFamily,
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../platform/live-updates/live-events.ts";
import type { Logger } from "../../../../platform/logger.ts";
import type {
  ModuleDefinition,
  ModuleDiskSpace,
  ModuleFactory,
  ModulePlatform,
} from "../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { FakeMapSources } from "../../index.fixtures.ts";
import { locationModule } from "../../index.ts";
import { createLocationModule } from "../../location.module.ts";

// Helpers the location's route tests share.

export interface Published {
  readonly event: LiveEventFields;
  readonly options: PublishOptions;
}

export interface LocationFamily extends Family {
  /** Every event the module published, in order, as it gave them to the platform's port. */
  readonly published: Published[];
  /** The location module the app runs. */
  readonly definition: ModuleDefinition;
}

const families: Family[] = [];

/** Closes every family made since; a test file calls it after each test. */
export async function closeLocationFamilies(): Promise<void> {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
}

export interface LocationFamilyOptions {
  /** Where map files are cut from; fakes that reach no network by default. */
  readonly mapSources?: FakeMapSources;
  /** The data volume as the module sees it; the test app's, with ample free space, by default. */
  readonly diskSpace?: ModuleDiskSpace;
  /** The app's logger, such as one a test reads the lines of; a silent one by default. */
  readonly logger?: Logger;
  /** Ports to give the module in place of the platform's, such as one that fails. */
  readonly ports?: (platform: ModulePlatform) => Partial<ModulePlatform>;
}

/** A family whose location module records what it publishes. */
export async function locationFamily(given: LocationFamilyOptions = {}): Promise<LocationFamily> {
  const published: Published[] = [];
  const mapSources = given.mapSources ?? new FakeMapSources();
  let definition: ModuleDefinition | undefined;
  const recording: ModuleFactory = (platform) => {
    definition = createLocationModule(
      {
        ...platform,
        ...(given.diskSpace === undefined ? {} : { diskSpace: given.diskSpace }),
        ...given.ports?.(platform),
        liveEvents: {
          publish(event, options) {
            published.push({ event, options });
            platform.liveEvents.publish(event, options);
          },
        },
      },
      mapSources,
    );
    return definition;
  };
  const others = instanceModules.filter((module) => module !== locationModule);
  const family = await makeFamily({
    modules: [...others, recording],
    ...(given.logger === undefined ? {} : { logger: given.logger }),
  });
  families.push(family);
  if (definition === undefined) throw new Error("The app made no location module.");
  return { ...family, published, definition };
}

export function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

export interface Call {
  readonly method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  readonly url: string;
  readonly payload?: object;
}

/** Who sends a call: a member's browser session, or a session's cookie, or the app's token. */
export type Sender = SignedInTestMember | { readonly cookie: string } | { readonly bearer: string };

export async function call(family: Family, sender: Sender, request: Call): Promise<InjectResponse> {
  return family.app.inject({
    method: request.method,
    url: request.url,
    headers:
      "bearer" in sender
        ? { authorization: `Bearer ${sender.bearer}` }
        : { ...apiHeaders, cookie: sender.cookie },
    ...(request.payload === undefined ? {} : { payload: request.payload }),
  });
}

export async function answered<Body>(
  response: Promise<InjectResponse>,
  status = 200,
): Promise<Body> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  return answer.json<Body>();
}

export async function locationNotificationsOf(
  family: Family,
  member: SignedInTestMember,
): Promise<NotificationPage["notifications"]> {
  const page = await answered<NotificationPage>(
    call(family, member, { method: "GET", url: "/api/v1/notifications" }),
  );
  return page.notifications.filter((each) => each.moduleKey === LOCATION_MODULE_KEY);
}

export async function expectStatus(
  response: Promise<InjectResponse>,
  status: number,
): Promise<void> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
}

/** Signs the member in once more, on a device they say is shared; answers that session's cookie. */
export async function signInOnSharedDevice(
  family: Family,
  member: SignedInTestMember,
): Promise<{ readonly cookie: string }> {
  const response = await family.app.inject({
    method: "POST",
    url: "/api/v1/session",
    headers: apiHeaders,
    remoteAddress: family.nextAddress(),
    payload: { username: member.member.username, password: MEMBER_PASSWORD, sharedDevice: true },
  });
  expect(response.statusCode, response.body).toBe(200);
  return { cookie: sessionCookieHeader(sessionTokenOf(response) ?? "") };
}
