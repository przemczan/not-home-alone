import {
  MODULE_EVENT_TYPE_PATTERN,
  MODULE_KEY_PATTERN,
  moduleAccessLevels,
} from "@nothomealone/contracts";
import type { ModuleDefinition } from "./module-definition.ts";

/** Thrown at start when a module's definition breaks the contract; the server then refuses to start. */
export class ModuleRegistrationError extends Error {
  override readonly name = "ModuleRegistrationError";
}

/**
 * The instance's modules, in the order they are listed, checked once at start against the parts of
 * the contract the types can't enforce.
 */
export class ModuleRegistry {
  readonly #modules: ReadonlyMap<string, ModuleDefinition>;

  constructor(definitions: readonly ModuleDefinition[]) {
    const modules = new Map<string, ModuleDefinition>();
    for (const definition of definitions) {
      assertValid(definition);
      if (modules.has(definition.key)) {
        throw new ModuleRegistrationError(`Two modules share the key ${definition.key}`);
      }
      modules.set(definition.key, definition);
    }
    this.#modules = modules;
  }

  all(): readonly ModuleDefinition[] {
    return [...this.#modules.values()];
  }

  get(key: string): ModuleDefinition | undefined {
    return this.#modules.get(key);
  }
}

function assertValid(definition: ModuleDefinition): void {
  // Read as unknown: the checks are for definitions the types would refuse.
  const key: unknown = definition.key;
  if (typeof key !== "string" || !MODULE_KEY_PATTERN.test(key)) {
    throw new ModuleRegistrationError(
      `The module key ${JSON.stringify(key)} is not kebab-case, such as shopping-list`,
    );
  }
  for (const { route } of definition.routes) {
    const name = `Route ${route.operationId} (${route.method} ${route.path}) of module ${key}`;
    if (route.module !== key) {
      throw new ModuleRegistrationError(
        `${name} names the module ${JSON.stringify(route.module)}, not its own`,
      );
    }
    if (!(moduleAccessLevels as readonly unknown[]).includes(route.access)) {
      throw new ModuleRegistrationError(
        `${name} needs a view or edit access level, or secret-link on a GET`,
      );
    }
    // Fails closed: a secret in a link may only read (docs/modules/decisions/0015-secret-link-access.md).
    if (route.access === "secret-link" && route.method !== "get") {
      throw new ModuleRegistrationError(
        `${name} has secret-link access, which only a GET may have`,
      );
    }
  }
  const eventTypes = new Set<string>();
  for (const { type } of definition.eventTypes) {
    if (!MODULE_EVENT_TYPE_PATTERN.test(type) || !type.startsWith(`${key}.`)) {
      throw new ModuleRegistrationError(
        `The live event type ${JSON.stringify(type)} of module ${key} is not ${key}.<name>`,
      );
    }
    if (eventTypes.has(type)) {
      throw new ModuleRegistrationError(`Module ${key} declares the live event type ${type} twice`);
    }
    eventTypes.add(type);
  }
}
