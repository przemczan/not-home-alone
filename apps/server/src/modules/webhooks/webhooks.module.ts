import { MAX_WEBHOOKS, WEBHOOKS_MODULE_KEY } from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { PlatformWebhookAudit } from "./adapters/audit/platform-webhook-audit.ts";
import { ContractEventBodies } from "./adapters/events/contract-event-bodies.ts";
import { webhooksRouteHandlers } from "./adapters/http/webhooks-handlers.ts";
import { PlatformWebhookSender } from "./adapters/sending/platform-webhook-sender.ts";
import { SealedWebhookSecrets } from "./adapters/signing/sealed-webhook-secrets.ts";
import { deleteWebhookData } from "./adapters/sqlite/delete-webhook-data.ts";
import { instanceFamilyId } from "./adapters/sqlite/instance-family.ts";
import { SqliteOutbox } from "./adapters/sqlite/sqlite-outbox.ts";
import { SqliteWebhookRepository } from "./adapters/sqlite/sqlite-webhook-repository.ts";
import { DeliverEvents } from "./application/deliver-events.ts";
import { ManageWebhooks } from "./application/manage-webhooks.ts";
import { RecordEvents } from "./application/record-events.ts";
import { DAY_MS } from "./domain/retries.ts";
import { canChooseType } from "./domain/webhook.ts";

/** How long a delivery is kept once it is delivered or given up. */
const FINISHED_KEPT_MS = 7 * DAY_MS;

/**
 * The composition root of Webhooks: an admin has chosen events sent to another address, each kept
 * with its change so a restart loses none (docs/integrations/webhooks.md).
 */
export function createWebhooksModule(platform: ModulePlatform): ModuleDefinition {
  const { database, clock, transactions, modules, connectionPlaces } = platform;
  const webhooks = new SqliteWebhookRepository(database.db);
  const outbox = new SqliteOutbox(database.db);
  const bodies = new ContractEventBodies();
  const secrets = new SealedWebhookSecrets(platform.seals.of(WEBHOOKS_MODULE_KEY));
  const familyId = (): string => instanceFamilyId(database.db);
  const shared = { webhooks, outbox, transactions, connectionPlaces, clock };

  const manageWebhooks = new ManageWebhooks({
    ...shared,
    secrets,
    audit: new PlatformWebhookAudit(platform.audit),
    mostWebhooks: MAX_WEBHOOKS,
  });
  const deliverEvents = new DeliverEvents({
    ...shared,
    bodies,
    secrets,
    sender: new PlatformWebhookSender(platform.outgoingRequests, clock),
    modules,
    alerts: platform.adminAlerts,
    logger: platform.logger,
    moduleKey: WEBHOOKS_MODULE_KEY,
    familyId,
    random: Math.random,
  });
  const recordEvents = new RecordEvents({
    ...shared,
    bodies,
    modules,
    moduleKey: WEBHOOKS_MODULE_KEY,
    familyId,
    recorded: () => {
      deliverEvents.wake();
    },
  });

  return {
    key: WEBHOOKS_MODULE_KEY,
    nameKey: "name",
    roleDefaults: { parent: "none", child: "none" },
    adminsOnly: true,
    routes: webhooksRouteHandlers({ manageWebhooks, deliverEvents }),
    eventTypes: [],
    webhooks: {
      canChoose: canChooseType,
      record: ({ type, ...ids }, audience) => {
        const [moduleKey = ""] = type.split(".");
        recordEvents.record({
          type,
          moduleKey,
          ids,
          atPlace: audience.kind === "connections" ? audience : null,
        });
      },
      thatMayKnowWhoIsHome: () =>
        modules.isOn(WEBHOOKS_MODULE_KEY)
          ? manageWebhooks.thatMayKnowWhoIsHome(familyId()).map(({ id, name }) => ({ id, name }))
          : [],
      toSetUpAgain: () =>
        modules.isOn(WEBHOOKS_MODULE_KEY)
          ? webhooks
              .list(familyId())
              .filter((webhook) => webhook.setUpAgain)
              .map(({ name }) => name)
          : [],
      moduleSwitchedOff: (moduleKey) => {
        recordEvents.drop({ moduleKey });
      },
    },
    backgroundWork: {
      start: () => {
        deliverEvents.start();
      },
      stop: () => deliverEvents.stop(),
    },
    hourlyChores: [
      {
        name: "delete old webhook deliveries",
        run: () => {
          transactions.run(() => {
            const now = clock.now();
            outbox.deleteFinishedBefore(familyId(), new Date(now.getTime() - FINISHED_KEPT_MS));
            webhooks.forgetExpiredSecrets(familyId(), now);
          });
        },
      },
    ],
    accessLost: ({ memberId }) => {
      if (memberId === null) recordEvents.drop();
    },
    // A webhook is the family's, so it outlives the admin who made it.
    memberRemoved: () => noFilesToRemove,
    deleteData: ({ tx, familyId: family }) => {
      deleteWebhookData(tx, family);
      return noFilesToRemove;
    },
  };
}
