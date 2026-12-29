import {
  problemTypes,
  webhooksRoutes,
  type Webhook as WebhookBody,
  type WebhookDelivery as WebhookDeliveryBody,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { auditOriginOf, type RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import type { DeliverEvents } from "../../application/deliver-events.ts";
import type { ManageWebhooks } from "../../application/manage-webhooks.ts";
import { isOn, type Webhook } from "../../domain/webhook.ts";
import type { ListedDelivery } from "../../ports/outbox.ts";
import type { AskingAdmin } from "../../ports/webhook-audit.ts";
import { answeringProblems } from "./problems.ts";

export interface WebhooksServices {
  readonly manageWebhooks: ManageWebhooks;
  readonly deliverEvents: Pick<DeliverEvents, "sendTest">;
}

export function webhooksRouteHandlers({
  manageWebhooks,
  deliverEvents,
}: WebhooksServices): readonly ModuleRoute[] {
  return [
    moduleRoute(webhooksRoutes.listWebhooks, async (_, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { webhooks: manageWebhooks.list(adminOf(context).familyId).map(webhookBody) },
      })),
    ),
    moduleRoute(webhooksRoutes.createWebhook, async ({ body }, context) =>
      answeringProblems(() => {
        const { webhook, secret } = manageWebhooks.make(adminOf(context), body);
        return { status: 201, body: { webhook: webhookBody(webhook), secret } };
      }),
    ),
    moduleRoute(webhooksRoutes.changeWebhook, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: webhookBody(manageWebhooks.change(adminOf(context), params.webhookId, body)),
      })),
    ),
    moduleRoute(webhooksRoutes.endWebhook, async ({ params }, context) =>
      answeringProblems(() => {
        manageWebhooks.end(adminOf(context), params.webhookId);
        return { status: 204 };
      }),
    ),
    moduleRoute(webhooksRoutes.replaceWebhookSecret, async ({ params }, context) =>
      answeringProblems(() => {
        const { webhook, secret } = manageWebhooks.replaceSecret(
          adminOf(context),
          params.webhookId,
        );
        return { status: 200, body: { webhook: webhookBody(webhook), secret } };
      }),
    ),
    moduleRoute(webhooksRoutes.testWebhook, async ({ params }) =>
      answeringProblems(async () => ({
        status: 200,
        body: await deliverEvents.sendTest(params.webhookId),
      })),
    ),
    moduleRoute(webhooksRoutes.listWebhookDeliveries, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          deliveries: manageWebhooks
            .latestDeliveries(adminOf(context).familyId, params.webhookId)
            .map(deliveryBody),
        },
      })),
    ),
  ];
}

/** The caller, whom the route's access has already found to be an admin. */
function adminOf(context: RequestContext): AskingAdmin {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId } = context.caller;
  return { familyId, memberId, origin: auditOriginOf(context) };
}

function webhookBody(webhook: Webhook): WebhookBody {
  return {
    id: webhook.id,
    name: webhook.name,
    address: webhook.address,
    inHomeNetwork: webhook.inHomeNetwork,
    events: [...webhook.events],
    setUpAgain: webhook.setUpAgain,
    madeBy: webhook.madeBy,
    createdAt: webhook.createdAt.toISOString(),
    state: stateOf(webhook),
    failingSince: webhook.failingSince?.toISOString() ?? null,
    switchedOffBecause: webhook.switchedOffBecause,
  };
}

function stateOf(webhook: Webhook): WebhookBody["state"] {
  if (!isOn(webhook)) return "switched-off";
  return webhook.failingSince === null ? "working" : "failing";
}

function deliveryBody(delivery: ListedDelivery): WebhookDeliveryBody {
  return {
    ...delivery,
    createdAt: delivery.createdAt.toISOString(),
    lastTriedAt: delivery.lastTriedAt?.toISOString() ?? null,
    nextTryAt: delivery.nextTryAt?.toISOString() ?? null,
  };
}
