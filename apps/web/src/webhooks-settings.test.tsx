import { problemTypes, type Webhook, type WebhookDelivery } from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, stubApi, type ApiCall } from "./test-app.tsx";

const url = "/api/v1/webhooks";
const pagePath = "/settings/integrations/webhooks/w1";

const dashboard: Webhook = {
  id: "w1",
  name: "Family dashboard",
  address: "https://hooks.example.com/nha",
  inHomeNetwork: false,
  events: ["task-added", "task-done"],
  madeBy: "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e",
  createdAt: "2026-11-08T10:00:00.000Z",
  state: "working",
  failingSince: null,
  switchedOffBecause: null,
};

const failing: Webhook = {
  ...dashboard,
  state: "failing",
  failingSince: "2026-12-10T07:40:00.000Z",
};

const delivered: WebhookDelivery = {
  id: "d1",
  eventType: "tasks.task-done",
  createdAt: "2026-12-12T09:31:00.000Z",
  state: "delivered",
  tries: 1,
  status: 200,
  failure: null,
  lastTriedAt: "2026-12-12T09:31:00.000Z",
  nextTryAt: null,
};

function open(
  path: string,
  webhooks: () => unknown,
  overrides: Record<string, (call: ApiCall) => unknown> = {},
) {
  const calls = stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/members": () => ({ members: [] }),
    "GET /api/v1/modules": () => ({ modules: [] }),
    "GET /api/v1/integrations/assistant-settings": () => ({ allowed: false, modules: [] }),
    "GET /api/v1/integrations/connections": () => ({ connections: [] }),
    [`GET ${url}`]: webhooks,
    [`GET ${url}/w1/deliveries`]: () => ({ deliveries: [] }),
    ...overrides,
  });
  return { calls, ...renderApp(path, []) };
}

const bodiesOf = (calls: readonly ApiCall[], method: string) =>
  calls
    .filter((call) => call.method === method && call.path.startsWith(url))
    .map(({ body }) => body);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T12:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Webhooks in Settings › Integrations", () => {
  it("makes one once its fields are right, shows its secret once and opens its page", async () => {
    let webhooks: readonly Webhook[] = [];
    const { calls, user } = open("/settings/integrations", () => ({ webhooks }), {
      [`POST ${url}`]: () => {
        webhooks = [dashboard];
        return Response.json({ webhook: dashboard, secret: "whsec_abc=" }, { status: 201 });
      },
    });

    await user.click(await screen.findByRole("button", { name: "New webhook" }));
    const form = await screen.findByRole("dialog", { name: "New webhook" });
    const save = within(form).getByRole("button", { name: "Make the webhook" });
    await user.click(save);
    expect(within(form).getByText("Give it a name.")).toBeInTheDocument();
    expect(within(form).getByText("Tick at least one.")).toBeInTheDocument();

    await user.type(within(form).getByRole("textbox", { name: "Name" }), " Family dashboard ");
    const address = within(form).getByRole("textbox", { name: "Address" });
    await user.type(address, "http://localhost:8123/hook");
    expect(within(form).getByText(/never calls its own machine/)).toBeInTheDocument();
    await user.clear(address);
    await user.type(address, "http://192.168.1.30:8123/hook");
    expect(within(form).getByText(/This address is in a home network\./)).toBeInTheDocument();
    await user.click(within(form).getByRole("checkbox", { name: /in my home network/ }));
    expect(within(form).queryByText(/This address is in a home network\./)).toBeNull();

    await user.click(within(form).getByRole("checkbox", { name: "Someone arrives at a place" }));
    expect(within(form).getByText("Don't lock up on this alone")).toBeInTheDocument();
    await user.click(within(form).getByRole("checkbox", { name: "A task is done" }));
    expect(bodiesOf(calls, "POST")).toEqual([]);
    await user.click(save);

    const ready = await screen.findByRole("dialog", { name: "The webhook is ready" });
    expect(within(ready).getByRole("textbox", { name: "Signing secret" })).toHaveTextContent(
      "whsec_abc=",
    );
    expect(bodiesOf(calls, "POST")).toEqual([
      {
        name: "Family dashboard",
        address: "http://192.168.1.30:8123/hook",
        inHomeNetwork: true,
        events: ["task-done", "someone-arrives-at-a-place"],
      },
    ]);
    await user.click(within(ready).getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("heading", { name: "Family dashboard" })).toBeInTheDocument();
  });

  it("lists each with how it is doing, and at ten says why there is no new one", async () => {
    const webhooks = Array.from({ length: 10 }, (_, index) => ({
      ...(index === 0 ? failing : dashboard),
      id: `w${String(index + 1)}`,
    }));
    open("/settings/integrations", () => ({ webhooks }));

    const [first, second] = await screen.findAllByRole("link", { name: /Family dashboard/ });
    expect(first).toHaveTextContent("hooks.example.com · 2 events");
    expect(first).toHaveTextContent("Failing since December 10");
    expect(second).toHaveTextContent("Working");
    expect(screen.getByText("10 is the most. End one to add another.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New webhook" })).toBeNull();
  });

  it("says their module is off without asking for them", async () => {
    const { calls } = open("/settings/integrations", () => ({ webhooks: [] }), {
      "GET /api/v1/modules": () => ({
        modules: [{ key: "webhooks", on: false, permission: "edit", requires: [] }],
      }),
    });
    expect(await screen.findByText("The Webhooks module is switched off")).toBeInTheDocument();
    expect(calls.some(({ path }) => path === url)).toBe(false);
  });
});

it.each(["/settings/integrations", pagePath])(
  "%s is not available to a member who isn't an admin",
  async (path) => {
    const { calls } = open(path, () => ({ webhooks: [dashboard] }), {
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
    });
    expect(await screen.findByRole("heading", { name: "Not available" })).toBeInTheDocument();
    expect(calls.some((call) => call.path === url)).toBe(false);
  },
);

describe("A webhook's page", () => {
  it("says why it fails and when each delivery is tried again", async () => {
    const waiting: WebhookDelivery = {
      ...delivered,
      id: "d2",
      state: "waiting",
      tries: 3,
      status: 503,
      nextTryAt: "2026-12-12T12:07:00.000Z",
    };
    // A test changes nothing about how the webhook is doing, so its 401 isn't the reason.
    const test: WebhookDelivery = {
      ...delivered,
      id: "d3",
      eventType: "webhooks.test",
      state: "given-up",
      status: 401,
      lastTriedAt: "2026-12-12T11:00:00.000Z",
    };
    const older = Array.from({ length: 5 }, (_, index) => ({
      ...delivered,
      id: `older${String(index)}`,
    }));
    const { user } = open(pagePath, () => ({ webhooks: [failing] }), {
      [`GET ${url}/w1/deliveries`]: () => ({ deliveries: [test, waiting, ...older] }),
    });

    expect(await screen.findByText(/The address answered 503\./)).toBeInTheDocument();
    const list = screen.getByRole("region", { name: /Last deliveries/ });
    const rows = () => within(list).getAllByRole("listitem");
    expect(rows()[0]).toHaveTextContent("401A test is tried once");
    expect(rows()[1]).toHaveTextContent(/503Next try: \d/);
    expect(rows()[2]).toHaveTextContent("Delivered · 200");
    expect(rows()).toHaveLength(5);
    await user.click(within(list).getByRole("button", { name: "Show 2 more" }));
    expect(rows()).toHaveLength(7);
  });

  it("tests it, and says why a test didn't arrive until one does", async () => {
    const results = [
      { delivered: false, status: null, failure: "timed-out" },
      { delivered: true, status: 204, failure: null },
    ];
    const { user } = open(pagePath, () => ({ webhooks: [dashboard] }), {
      [`POST ${url}/w1/test`]: () => results.shift(),
    });
    const send = await screen.findByRole("button", { name: "Send a test" });
    await user.click(send);
    expect(await screen.findByText("The test didn't arrive")).toBeInTheDocument();
    expect(screen.getByText("The address didn't answer in 10 seconds.")).toBeInTheDocument();
    await user.click(send);
    expect(
      await screen.findByText("The test arrived. The address answered 204."),
    ).toBeInTheDocument();
    expect(screen.queryByText("The test didn't arrive")).toBeNull();
  });

  it("switches it off and on, gives it a new secret and ends it", async () => {
    let webhooks: readonly Webhook[] = [dashboard];
    const { calls, user } = open(pagePath, () => ({ webhooks }), {
      [`PATCH ${url}/w1`]: () => {
        const [webhook] = webhooks;
        webhooks = [
          webhook === dashboard
            ? { ...dashboard, state: "switched-off", switchedOffBecause: "admin" }
            : dashboard,
        ];
        return webhooks[0];
      },
      [`POST ${url}/w1/secret`]: () => ({ webhook: dashboard, secret: "whsec_new=" }),
      [`DELETE ${url}/w1`]: () => {
        webhooks = [];
        return new Response(null, { status: 204 });
      },
    });

    await user.click(await screen.findByRole("button", { name: "Switch it off" }));
    expect(await screen.findByText("Switched off by an admin")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Switch it on" }));
    await screen.findByRole("button", { name: "Switch it off" });
    expect(bodiesOf(calls, "PATCH")).toEqual([{ on: false }, { on: true }]);

    await user.click(screen.getByRole("button", { name: "New signing secret" }));
    const made = await screen.findByRole("dialog", { name: "The new signing secret" });
    expect(made).toHaveTextContent("whsec_new=");
    await user.click(within(made).getByRole("button", { name: "Done" }));

    await user.click(screen.getByRole("button", { name: "End the webhook" }));
    const asked = await screen.findByRole("dialog", {
      name: "End the webhook Family dashboard?",
    });
    await user.click(within(asked).getByRole("button", { name: "End the webhook" }));
    expect(await screen.findByText("No webhooks")).toBeInTheDocument();
  });

  it("keeps the edit form open with the server's refusal in words", async () => {
    const { user } = open(pagePath, () => ({ webhooks: [dashboard] }), {
      [`PATCH ${url}/w1`]: () => problem(problemTypes.webhookAddressNotAllowed, 422),
    });
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const form = await screen.findByRole("dialog", { name: "Edit Family dashboard" });
    await user.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(form).toHaveTextContent("This address isn't allowed.");
    });
  });

  it("renames one the update left with no events, without choosing any", async () => {
    const { calls, user } = open(
      pagePath,
      () => ({ webhooks: [{ ...dashboard, events: [], setUpAgain: true }] }),
      { [`PATCH ${url}/w1`]: () => ({ ...dashboard, name: "Lights", events: [] }) },
    );
    expect(await screen.findByText("Nothing, until you choose its events")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const form = await screen.findByRole("dialog", { name: "Edit Family dashboard" });
    const name = within(form).getByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Lights");
    await user.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(bodiesOf(calls, "PATCH")).toEqual([
        { name: "Lights", address: dashboard.address, inHomeNetwork: false },
      ]);
    });
  });

  it("marks one to set up again, until its admin chooses events or says it is fine", async () => {
    let webhook: Webhook = { ...dashboard, setUpAgain: true };
    const { calls, user, router } = open(
      "/settings/integrations",
      () => ({ webhooks: [webhook] }),
      {
        "GET /api/v1/modules": () => ({
          modules: [{ key: "location", on: true, requires: [], permission: "view" }],
        }),
        "GET /api/v1/location/places": () => ({
          places: ["Home", "School", "Grandma's", "Allotment"].map((name) => ({
            id: crypto.randomUUID(),
            name,
            latitude: 52.2,
            longitude: 21,
            radiusM: 150,
            icon: "pin",
            createdBy: dashboard.madeBy,
            connectionsMayKnow: name !== "School",
          })),
        }),
        [`PATCH ${url}/w1`]: () => {
          webhook = { ...webhook, setUpAgain: false };
          return webhook;
        },
      },
    );

    expect(await screen.findByRole("link", { name: /Family dashboard/ })).toHaveTextContent(
      "Set up again",
    );
    await router.navigate({ href: pagePath });
    expect(await screen.findByText("Set this webhook up again")).toBeVisible();
    expect(screen.getByText(/Its 2 other events stay as they are\./)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Choose events" }));
    const form = await screen.findByRole("dialog", { name: "Edit Family dashboard" });
    expect(
      await within(form).findByText(/Places a Parent ticked: Home, Grandma's, Allotment\./),
    ).toBeVisible();
    await user.click(within(form).getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("button", { name: "It's fine as it is" }));
    await waitFor(() => {
      expect(screen.queryByText("Set this webhook up again")).toBeNull();
    });
    expect(bodiesOf(calls, "PATCH")).toEqual([{ setUpAgain: false }]);
  });

  it("says a webhook that isn't there may have been ended", async () => {
    open(pagePath, () => ({ webhooks: [] }));
    expect(await screen.findByText("This webhook isn't here")).toBeInTheDocument();
  });
});
