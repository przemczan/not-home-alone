import { webhooksRoutes, type Webhook, type WebhookEventChoice } from "@nothomealone/contracts";
import type { WebhookFields } from "../../../api/webhooks.ts";

/** The dialog's fields as they are typed. */
export interface WebhookForm {
  readonly name: string;
  readonly address: string;
  readonly inHomeNetwork: boolean;
  readonly events: readonly WebhookEventChoice[];
}

/** The fields' problems, each the end of its text's key under `form`. */
export interface WebhookFormProblems {
  readonly name?: "nameRequired";
  readonly address?:
    | "addressInvalid"
    | "addressHasSignIn"
    | "addressIsThisMachine"
    | "addressNeedsHome"
    | "addressIsHome";
  readonly events?: "eventsRequired";
}

export function formOf(webhook: Webhook | undefined): WebhookForm {
  return {
    name: webhook?.name ?? "",
    address: webhook?.address ?? "",
    inHomeNetwork: webhook?.inHomeNetwork ?? false,
    events: webhook?.events ?? [],
  };
}

const addressSchema = webhooksRoutes.createWebhook.request.body.shape.address;

/**
 * The private ranges a home network uses, as `URL` writes an address in them; 100.64.0.0/10 is a
 * private overlay's, such as Tailscale's.
 */
const homeAddress =
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)[\d.]+$|^\[f[cd][\da-f]{2}:/;

/** The server's own machine by loopback, which no delivery ever goes to, the box ticked or not. */
const loopbackAddress = /^(localhost|127\.[\d.]+|\[::1\])$/;

function addressProblem(address: string, inHomeNetwork: boolean): WebhookFormProblems["address"] {
  if (!addressSchema.safeParse(address).success) return "addressInvalid";
  const { protocol, hostname, username, password } = new URL(address);
  if (username !== "" || password !== "") return "addressHasSignIn";
  if (loopbackAddress.test(hostname)) return "addressIsThisMachine";
  if (inHomeNetwork) return undefined;
  // The server finds the rest out at the first delivery, once it knows where the name leads.
  if (homeAddress.test(hostname)) return "addressIsHome";
  return protocol === "https:" ? undefined : "addressNeedsHome";
}

/**
 * The webhook the form describes, or what stops it from being one. It may be told about nothing
 * only while `saved` is: the update that ended home or away left some webhooks so.
 */
export function webhookOf(
  form: WebhookForm,
  saved?: Webhook,
):
  | { readonly fields: WebhookFields }
  | { readonly fields: undefined; readonly problems: WebhookFormProblems } {
  const name = form.name.trim();
  const address = form.address.trim();
  const problem = addressProblem(address, form.inHomeNetwork);
  const eventsMissing = form.events.length === 0 && saved?.events.length !== 0;
  if (name !== "" && problem === undefined && !eventsMissing) {
    return {
      fields: { name, address, inHomeNetwork: form.inHomeNetwork, events: [...form.events] },
    };
  }
  return {
    fields: undefined,
    problems: {
      ...(name === "" ? { name: "nameRequired" } : {}),
      ...(problem === undefined ? {} : { address: problem }),
      ...(eventsMissing ? { events: "eventsRequired" } : {}),
    },
  };
}

/**
 * What an edit asks to change. Events left as they were aren't sent, as saving them says that a
 * webhook to set up again is set up
 * (docs/integrations/decisions/0008-places-for-connections.md#how-home-or-away-ends-user).
 */
export function changeOf(fields: WebhookFields, saved: Webhook): Partial<WebhookFields> {
  const { events, ...others } = fields;
  const sameEvents =
    events.length === saved.events.length && events.every((event) => saved.events.includes(event));
  return sameEvents ? others : fields;
}
