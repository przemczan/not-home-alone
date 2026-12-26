import {
  MODULE_EVENT_TYPE_PATTERN,
  MODULE_KEY_PATTERN,
  moduleAccessLevels,
} from "@nothomealone/contracts";
import type { ModuleDefinition, ModuleWebhooks } from "./module-definition.ts";
import type { ModuleWithFamilyPost } from "./module-family-posts.ts";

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
  readonly #familyPostTarget: ModuleWithFamilyPost | undefined;

  constructor(definitions: readonly ModuleDefinition[]) {
    const modules = new Map<string, ModuleDefinition>();
    for (const definition of definitions) {
      assertValid(definition);
      if (modules.has(definition.key)) {
        throw new ModuleRegistrationError(`Two modules share the key ${definition.key}`);
      }
      modules.set(definition.key, definition);
    }
    assertRequirementsValid(modules);
    assertAssistantActionsValid(modules);
    this.#familyPostTarget = familyPostTargetOf(modules);
    this.#modules = modules;
  }

  all(): readonly ModuleDefinition[] {
    return [...this.#modules.values()];
  }

  /** The one module that takes family posts, if any. */
  familyPostTarget(): ModuleWithFamilyPost | undefined {
    return this.#familyPostTarget;
  }

  /** What sends events to other addresses, from the one module that does, if any. */
  webhooks(): ModuleWebhooks | undefined {
    return this.all().find((module) => module.webhooks !== undefined)?.webhooks;
  }

  get(key: string): ModuleDefinition | undefined {
    return this.#modules.get(key);
  }

  /** The modules the module requires, directly (docs/modules/decisions/0016-required-modules.md). */
  requirementsOf(key: string): readonly string[] {
    return this.#modules.get(key)?.requires ?? [];
  }

  /**
   * Every module that needs the module, directly or through another, in the order they are listed:
   * the ones switched off with it.
   */
  dependantsOf(key: string): readonly string[] {
    const dependants = new Set<string>();
    const reach = (requiredKey: string): void => {
      for (const module of this.#modules.values()) {
        if (module.requires?.includes(requiredKey) === true && !dependants.has(module.key)) {
          dependants.add(module.key);
          reach(module.key);
        }
      }
    };
    reach(key);
    return [...this.#modules.keys()].filter((moduleKey) => dependants.has(moduleKey));
  }
}

/** The module that takes family posts: at most one may, as a post names none. */
function familyPostTargetOf(
  modules: ReadonlyMap<string, ModuleDefinition>,
): ModuleWithFamilyPost | undefined {
  const targets = [...modules.values()].filter(
    (module): module is ModuleWithFamilyPost => module.familyPost !== undefined,
  );
  if (targets.length > 1) {
    throw new ModuleRegistrationError(
      `Only one module may take family posts; ${targets.map((module) => module.key).join(", ")} do`,
    );
  }
  return targets[0];
}

/** Assistants name an action and a kind of item without its module, so each is one module's alone. */
function assertAssistantActionsValid(modules: ReadonlyMap<string, ModuleDefinition>): void {
  const definitions = [...modules.values()];
  const names = {
    "assistant action": definitions.flatMap(
      ({ assistant }) => assistant?.actions.map(({ name }) => name) ?? [],
    ),
    "kind of item assistants read": definitions.flatMap(({ assistant }) =>
      Object.keys(assistant?.readers ?? {}),
    ),
  };
  for (const [what, all] of Object.entries(names)) {
    const twice = all.find((name, index) => all.indexOf(name) !== index);
    if (twice !== undefined) {
      throw new ModuleRegistrationError(`The ${what} ${twice} is declared twice`);
    }
  }
}

/** Every module a module requires is registered, and no module requires itself through others. */
function assertRequirementsValid(modules: ReadonlyMap<string, ModuleDefinition>): void {
  for (const module of modules.values()) {
    for (const required of module.requires ?? []) {
      if (!modules.has(required)) {
        throw new ModuleRegistrationError(
          `Module ${module.key} requires ${JSON.stringify(required)}, which no module is`,
        );
      }
    }
  }
  const done = new Set<string>();
  const visit = (key: string, path: readonly string[]): void => {
    if (path.includes(key)) {
      throw new ModuleRegistrationError(
        `Modules require each other in a cycle: ${[...path, key].join(" → ")}`,
      );
    }
    if (done.has(key)) return;
    for (const required of modules.get(key)?.requires ?? []) visit(required, [...path, key]);
    done.add(key);
  };
  for (const key of modules.keys()) visit(key, []);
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
        `${name} needs a view, edit or admin access level, or secret-link on a GET`,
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
  assertTodayCardsValid(definition);
}

/**
 * Each Today card has its own kebab-case key and reads only the module's own view GET routes, so
 * it goes through the same route gate as the module's pages (docs/modules/spec.md#today-cards).
 */
function assertTodayCardsValid(definition: ModuleDefinition): void {
  const { key } = definition;
  const cardKeys = new Set<string>();
  for (const card of definition.todayCards ?? []) {
    // Read as unknown: the check is for definitions the types would refuse.
    const cardKey: unknown = card.key;
    if (typeof cardKey !== "string" || !MODULE_KEY_PATTERN.test(cardKey)) {
      throw new ModuleRegistrationError(
        `The Today card key ${JSON.stringify(cardKey)} of module ${key} is not kebab-case, such as to-buy`,
      );
    }
    if (cardKeys.has(cardKey)) {
      throw new ModuleRegistrationError(`Module ${key} declares the Today card ${cardKey} twice`);
    }
    cardKeys.add(cardKey);
    for (const read of card.reads) {
      const name = `The Today card ${cardKey} of module ${key} reads ${read.operationId}`;
      if (!definition.routes.some(({ route }) => route === read)) {
        throw new ModuleRegistrationError(`${name}, which isn't one of the module's routes`);
      }
      if (read.method !== "get" || read.access !== "view") {
        throw new ModuleRegistrationError(`${name}, which isn't a GET with view access`);
      }
    }
  }
}
