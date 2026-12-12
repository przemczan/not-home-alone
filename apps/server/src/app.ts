import fastifyCookie from "@fastify/cookie";
import { routeTable, type RouteDefinition } from "@nothomealone/contracts";
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { createAccountsModule, type PasswordHasher } from "./modules/accounts/index.ts";
import { systemClock, type Clock } from "./platform/clock.ts";
import { instanceOrigin, type Config } from "./platform/config.ts";
import type { Database } from "./platform/database/open.ts";
import type { DomainEventBus } from "./platform/events/domain-event-bus.ts";
import { SessionEndedHook } from "./platform/http/caller.ts";
import { frameworkErrorHandler, registerErrorHandler } from "./platform/http/error-handler.ts";
import { registerNotFound } from "./platform/http/not-found.ts";
import { createPlatformHandlers } from "./platform/http/platform-routes.ts";
import { registerRequestContext } from "./platform/http/request-context.ts";
import { registerRequestOriginCheck } from "./platform/http/request-origin.ts";
import {
  registerRoutes,
  RouteRegistrationError,
  type RouteHandlers,
} from "./platform/http/routes.ts";
import { registerSecurityHeaders } from "./platform/http/security-headers.ts";
import { registerStaticWeb } from "./platform/http/static-web.ts";
import type { Logger } from "./platform/logger.ts";

export const BODY_LIMIT_BYTES = 1024 * 1024;

/** More routes, registered through the same checks as the route table (tests use it). */
export interface ExtraRoutes {
  readonly table: readonly RouteDefinition[];
  readonly handlers: RouteHandlers;
}

export interface AppDependencies {
  readonly logger: Logger;
  readonly db: Database;
  /** The instance's family, which every request belongs to. */
  readonly familyId: string;
  readonly events: DomainEventBus;
  /** Told when a session ends, such as on sign-out; one of its own when left out. */
  readonly sessionEnded?: SessionEndedHook;
  readonly clock?: Clock;
  /** argon2id by default; tests may pass a faster one. */
  readonly passwordHasher?: PasswordHasher;
  /** The built web app's folder; without it, the server answers the API alone. */
  readonly webRoot?: string;
  readonly extraRoutes?: ExtraRoutes;
}

/** The composition root: the Fastify app with every route and its security baseline. It doesn't listen. */
export async function buildApp(config: Config, deps: AppDependencies): Promise<FastifyInstance> {
  // Widened: Fastify typed with pino's own Logger is a different FastifyInstance type than the
  // one every plugin and helper takes.
  const loggerInstance: FastifyBaseLogger = deps.logger;
  const app = Fastify({
    loggerInstance,
    bodyLimit: BODY_LIMIT_BYTES,
    return503OnClosing: true,
    frameworkErrors: frameworkErrorHandler,
    // The app listens on loopback behind the admin's proxy, the only one it trusts for the
    // client's address (docs/installation/decisions/0010-outside-access.md).
    trustProxy: "loopback",
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  // Only JSON bodies parse; any other media type is a 415.
  app.removeContentTypeParser("text/plain");
  registerErrorHandler(app);

  await registerSecurityHeaders(app);
  await app.register(fastifyCookie);
  const clock = deps.clock ?? systemClock;
  const origin = instanceOrigin(config);
  const accounts = createAccountsModule({
    database: deps.db,
    clock,
    origin,
    sessionEnded: deps.sessionEnded ?? new SessionEndedHook(),
    ...(deps.passwordHasher === undefined ? {} : { passwordHasher: deps.passwordHasher }),
  });
  registerRequestOriginCheck(app, { origin });
  registerRequestContext(app, { familyId: deps.familyId, callers: accounts.callers });

  registerRoutes(
    app,
    routeTable,
    { ...createPlatformHandlers(config), ...accounts.handlers },
    { clock },
  );
  if (deps.extraRoutes !== undefined) {
    const known = new Set(routeTable.map((route) => route.operationId));
    const clash = deps.extraRoutes.table.filter((route) => known.has(route.operationId));
    if (clash.length > 0) {
      throw new RouteRegistrationError(
        `Extra routes clash with the route table: ${clash.map((route) => route.operationId).join(", ")}`,
      );
    }
    registerRoutes(app, deps.extraRoutes.table, deps.extraRoutes.handlers, { clock });
  }

  if (deps.webRoot !== undefined) await registerStaticWeb(app, deps.webRoot);
  registerNotFound(app, { web: deps.webRoot !== undefined });
  return app;
}
