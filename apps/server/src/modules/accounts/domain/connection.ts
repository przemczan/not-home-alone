import { CreateTasksNeedsTasks } from "./errors.ts";
import { LAST_USED_RESOLUTION_MS } from "./session.ts";

/** An `assistant` acts as its member, an `integration-session` as itself. */
export type ConnectionKind = "assistant" | "integration-session";

/** A connection's permission on a module; an integration session never has edit. */
export type ConnectionPermission = "edit" | "view" | "none";

/** The modules an integration session may be given (docs/integrations/home-assistant.md). */
export const sessionModules = ["calendar", "shopping-list", "tasks"] as const;
export type SessionModule = (typeof sessionModules)[number];

export interface ConnectionModule {
  readonly key: string;
  readonly permission: ConnectionPermission;
}

/** What a connection may do beyond reading modules; each is off until an admin turns it on. */
export interface ConnectionAbilities {
  readonly sendNotifications: boolean;
  readonly createTasks: boolean;
  readonly knowWhoIsHome: boolean;
}

/** Something outside the family let in (docs/integrations/spec.md#connections). */
export interface Connection {
  readonly id: string;
  readonly familyId: string;
  readonly kind: ConnectionKind;
  readonly name: string;
  /** The member who made it. */
  readonly madeBy: string;
  /** The member an assistant acts as; null for an integration session. */
  readonly memberId: string | null;
  readonly createdAt: Date;
  readonly lastUsedAt: Date | null;
  /** When it ended; the connection is kept for its name on what was made through it. */
  readonly endedAt: Date | null;
  readonly modules: readonly ConnectionModule[];
  readonly abilities: ConnectionAbilities;
  /** The app an assistant signed in from; null for an integration session, or once it is deleted. */
  readonly clientId: string | null;
  /** Whether an assistant given Calendar also reads outside calendars. */
  readonly outsideCalendars: boolean;
}

/** What an admin gives or changes of an integration session; what is left out stays. */
export interface ConnectionChange {
  readonly name?: string | undefined;
  readonly modules?:
    Readonly<Partial<Record<SessionModule, "view" | "none" | undefined>>> | undefined;
  readonly abilities?:
    { readonly [Ability in keyof ConnectionAbilities]?: boolean | undefined } | undefined;
}

/** A new integration session: view on every module it may be given, and no ability, by default. */
export function newIntegrationSession(
  made: Pick<Connection, "id" | "familyId" | "name" | "madeBy" | "createdAt">,
  reach: Omit<ConnectionChange, "name">,
): Connection {
  return changedIntegrationSession(
    {
      ...made,
      kind: "integration-session",
      memberId: null,
      lastUsedAt: null,
      endedAt: null,
      modules: sessionModules.map((key) => ({ key, permission: "view" })),
      abilities: { sendNotifications: false, createTasks: false, knowWhoIsHome: false },
      clientId: null,
      outsideCalendars: false,
    },
    reach,
  );
}

/** Throws `CreateTasksNeedsTasks` when it would create tasks without view on Tasks. */
export function changedIntegrationSession(
  connection: Connection,
  change: ConnectionChange,
): Connection {
  const { abilities } = connection;
  const changed: Connection = {
    ...connection,
    name: change.name ?? connection.name,
    modules: sessionModules.map((key) => ({
      key,
      permission: change.modules?.[key] ?? permissionOn(connection, key),
    })),
    abilities: {
      sendNotifications: change.abilities?.sendNotifications ?? abilities.sendNotifications,
      createTasks: change.abilities?.createTasks ?? abilities.createTasks,
      knowWhoIsHome: change.abilities?.knowWhoIsHome ?? abilities.knowWhoIsHome,
    },
  };
  if (changed.abilities.createTasks && permissionOn(changed, "tasks") === "none") {
    throw new CreateTasksNeedsTasks();
  }
  return changed;
}

/** The connection's permission on a module; none on one it wasn't given. */
export function permissionOn(
  connection: Pick<Connection, "modules">,
  moduleKey: string,
): ConnectionPermission {
  return connection.modules.find((module) => module.key === moduleKey)?.permission ?? "none";
}

/** Whether its last use is old enough to be written again, as a session's. */
export function needsLastUsedUpdate(connection: Connection, now: Date): boolean {
  return (
    connection.lastUsedAt === null ||
    now.getTime() - connection.lastUsedAt.getTime() >= LAST_USED_RESOLUTION_MS
  );
}
