import { PLATFORM_EVENT_TYPE_PATTERN } from "@nothomealone/contracts";
import type { ModuleDefinition, ModuleNotificationType } from "../modules/module-definition.ts";
import { PLATFORM_NOTIFICATION_NAMESPACE } from "./platform-notification-types.ts";

/** Thrown at start when a notification type breaks the rules; the server then refuses to start. */
export class NotificationTypeRegistrationError extends Error {
  override readonly name = "NotificationTypeRegistrationError";
}

/** A declared type, with where it comes from. */
export interface RegisteredNotificationType {
  /** The full type: `<moduleKey>.<name>`, or a platform type's name. */
  readonly type: string;
  /** The module that declares it; null for a platform type. */
  readonly moduleKey: string | null;
  /** The translation namespace its keys are in: the module's key, or `notifications`. */
  readonly namespace: string;
  /** Whether a member may have it emailed to them: the declaration's `offersEmail`, true when left out. */
  readonly offersEmail: boolean;
  readonly declaration: ModuleNotificationType;
}

/**
 * Every notification type the instance sends: each module's and the platform's, checked once at
 * start. A name must be kebab-case, a full type unique, and only the platform may declare an
 * `admins` type.
 */
export class NotificationTypeRegistry {
  readonly #types: ReadonlyMap<string, RegisteredNotificationType>;

  constructor(
    modules: readonly Pick<ModuleDefinition, "key" | "notificationTypes">[],
    platformTypes: readonly ModuleNotificationType[],
  ) {
    const registered = [
      ...platformTypes.map((declaration) => registeredOf(declaration, null)),
      ...modules.flatMap((module) =>
        (module.notificationTypes ?? []).map((declaration) =>
          registeredOf(declaration, module.key),
        ),
      ),
    ];
    const types = new Map<string, RegisteredNotificationType>();
    for (const each of registered) {
      if (types.has(each.type)) {
        throw new NotificationTypeRegistrationError(
          `The notification type ${each.type} is declared twice`,
        );
      }
      types.set(each.type, each);
    }
    this.#types = types;
  }

  all(): readonly RegisteredNotificationType[] {
    return [...this.#types.values()];
  }

  get(type: string): RegisteredNotificationType | undefined {
    return this.#types.get(type);
  }
}

function registeredOf(
  declaration: ModuleNotificationType,
  moduleKey: string | null,
): RegisteredNotificationType {
  const owner = moduleKey === null ? "the platform" : `module ${moduleKey}`;
  // Read as unknown: the check is for declarations the types would refuse.
  const name: unknown = declaration.name;
  if (typeof name !== "string" || !PLATFORM_EVENT_TYPE_PATTERN.test(name)) {
    throw new NotificationTypeRegistrationError(
      `The notification type ${JSON.stringify(name)} of ${owner} is not kebab-case, such as item-added`,
    );
  }
  if (moduleKey !== null && declaration.audience === "admins") {
    throw new NotificationTypeRegistrationError(
      `Module ${moduleKey} declares the admins notification type ${name}; only the platform may`,
    );
  }
  return {
    type: moduleKey === null ? name : `${moduleKey}.${name}`,
    moduleKey,
    namespace: moduleKey ?? PLATFORM_NOTIFICATION_NAMESPACE,
    offersEmail: declaration.offersEmail ?? true,
    declaration,
  };
}
