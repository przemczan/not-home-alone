// The AI provider and "Just say it" (docs/integrations/ai-provider.md), as the composition root
// wires it.
import type { AiProviderAdminReason } from "@nothomealone/contracts";
import type { Language } from "@nothomealone/translations";
import type { AuditLog } from "../audit/audit-log.ts";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import type { RouteHandlers } from "../http/routes.ts";
import type { ModuleAccess } from "../live-updates/audience-filter.ts";
import type { Logger } from "../logger.ts";
import type { ModuleMembers } from "../modules/index.ts";
import type { NotificationDelivery } from "../notifications/index.ts";
import { AI_PROVIDER_NEEDS_ADMIN } from "../notifications/platform-notification-types.ts";
import type { OutgoingRequests } from "../outgoing-requests/outgoing-request.ts";
import { AiProviderCalls } from "./ai-provider-calls.ts";
import { AiProviderClient } from "./ai-provider-client.ts";
import { createAiProviderHandlers } from "./ai-provider-routes.ts";
import { AiProviderSettings } from "./ai-provider-settings.ts";
import { createJustSayItHandlers } from "./just-say-it-routes.ts";

/** Where the admin alert leads. */
const INTEGRATIONS_SETTINGS_PATH = "/settings/integrations";

export interface AiProviderPlatformDependencies {
  readonly db: Db;
  readonly familyId: string;
  readonly clock: Clock;
  /** The instance's secret key, which seals the provider's key. */
  readonly secretKey: Uint8Array;
  readonly requests: OutgoingRequests;
  readonly moduleAccess: ModuleAccess;
  readonly members: Pick<ModuleMembers, "list" | "permissionFor">;
  readonly languageOf: (memberId: string) => Language;
  readonly timeZoneOf: (memberId: string) => string;
  readonly familyTimeZone: () => string;
  readonly delivery: Pick<NotificationDelivery, "deliver">;
  readonly auditLog: Pick<AuditLog, "record">;
  readonly logger: Logger;
}

/** The handlers of the AI provider's settings and of "Just say it". */
export function createAiProviderPlatform(
  dependencies: AiProviderPlatformDependencies,
): RouteHandlers {
  const { delivery, logger } = dependencies;
  const settings = new AiProviderSettings(dependencies);
  const client = new AiProviderClient(dependencies.requests);
  const alert = async (reason: AiProviderAdminReason): Promise<void> => {
    try {
      await delivery.deliver({
        type: AI_PROVIDER_NEEDS_ADMIN,
        recipients: { kind: "admins" },
        params: { context: reason },
        link: INTEGRATIONS_SETTINGS_PATH,
      });
    } catch (error) {
      logger.error({ err: error, reason }, "The AI provider alert couldn't be sent");
    }
  };
  const calls = new AiProviderCalls({
    client,
    settings,
    // The member waiting for an answer doesn't wait for the alert too.
    alertAdmins: (reason) => void alert(reason),
  });
  return {
    ...createAiProviderHandlers({ ...dependencies, settings, calls, client }),
    ...createJustSayItHandlers({ ...dependencies, settings, calls }),
  };
}
