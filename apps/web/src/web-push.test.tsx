import {
  problemTypes,
  pushSubscriptionSchema,
  type PushSubscriptionJson,
  type WebPush,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { reconcile, turnOn } from "./shell/push-device.ts";
import { registerServiceWorker } from "./shell/service-worker.ts";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

const pushUrl = "/api/v1/notifications/push";
const subscriptionUrl = "/api/v1/notifications/push/subscription";

/** The server's VAPID public key, base64url, and the bytes it stands for. */
const currentKey = { text: "BAECAw", bytes: [4, 1, 2, 3] };
const earlierKey = { text: "BAkICQ", bytes: [4, 9, 8, 9] };

/** A browser's push subscription. */
interface FakeSubscription {
  readonly endpoint: string;
  readonly options: { readonly applicationServerKey: ArrayBuffer; readonly userVisibleOnly: true };
  readonly unsubscribe: Mock<() => Promise<boolean>>;
  readonly toJSON: () => PushSubscriptionJson;
}

/** The browser's push manager: this device's subscription, if any. */
interface FakePushManager {
  current: FakeSubscription | null;
  subscriptions: number;
  readonly getSubscription: () => Promise<FakeSubscription | null>;
  readonly subscribe: Mock<(options: PushSubscriptionOptionsInit) => Promise<FakeSubscription>>;
}

/** A browser's push subscription, made with `key`. */
function fakeSubscription(endpoint: string, key: readonly number[]): FakeSubscription {
  const subscription: FakeSubscription = {
    endpoint,
    options: { applicationServerKey: new Uint8Array(key).buffer, userVisibleOnly: true },
    unsubscribe: vi.fn<() => Promise<boolean>>(() => {
      if (pushManager.current === subscription) pushManager.current = null;
      return Promise.resolve(true);
    }),
    toJSON: () => ({
      endpoint,
      expirationTime: null,
      keys: { p256dh: "BPublicKey", auth: "secret" },
    }),
  };
  return subscription;
}

const pushManager: FakePushManager = {
  current: null,
  subscriptions: 0,
  getSubscription: () => Promise.resolve(pushManager.current),
  subscribe: vi.fn<(options: PushSubscriptionOptionsInit) => Promise<FakeSubscription>>(
    ({ applicationServerKey }) => {
      pushManager.subscriptions += 1;
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the bytes push-device.ts gives.
      const key = [...(applicationServerKey as Uint8Array)];
      pushManager.current = fakeSubscription(
        `https://fcm.googleapis.com/fcm/send/device-${String(pushManager.subscriptions)}`,
        key,
      );
      return Promise.resolve(pushManager.current);
    },
  ),
};

const registration = { update: () => Promise.resolve(), pushManager };
const container = {
  register: () => Promise.resolve(registration),
  ready: Promise.resolve(registration),
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
};

/** What the browser has said of notifications, and what it answers when asked. */
const notification: {
  permission: NotificationPermission;
  answer: NotificationPermission;
  readonly requestPermission: Mock<() => Promise<NotificationPermission>>;
} = {
  permission: "default",
  answer: "granted",
  requestPermission: vi.fn<() => Promise<NotificationPermission>>(() => {
    notification.permission = notification.answer;
    return Promise.resolve(notification.answer);
  }),
};

beforeAll(async () => {
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: container });
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a fake of the parts it uses.
  await registerServiceWorker(container as unknown as ServiceWorkerContainer);
});

beforeEach(() => {
  pushManager.current = null;
  pushManager.subscriptions = 0;
  pushManager.subscribe.mockClear();
  notification.permission = "default";
  notification.answer = "granted";
  notification.requestPermission.mockClear();
  // Only whether the browser has it counts.
  vi.stubGlobal("PushManager", {});
  vi.stubGlobal("Notification", notification);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The fake server's push state for this session, which PUT and DELETE change. */
function pushApi(initial: Partial<WebPush> = {}, routes: ApiRoutes = {}) {
  let state: WebPush = {
    vapidPublicKey: currentKey.text,
    sharedDevice: false,
    subscription: null,
    ...initial,
  };
  const calls = stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({ modules: [] }),
    [`GET ${pushUrl}`]: () => state,
    "GET /api/v1/account/notification-settings": () => ({
      timeZone: "Europe/Warsaw",
      quietHours: { enabled: false, from: "22:00", to: "07:00" },
      emailAvailability: "available",
      types: [],
    }),
    [`PUT ${subscriptionUrl}`]: (call) => {
      const { endpoint } = pushSubscriptionSchema.parse(call.body);
      state = { ...state, subscription: { endpoint } };
      return new Response(null, { status: 204 });
    },
    [`DELETE ${subscriptionUrl}`]: () => {
      state = { ...state, subscription: null };
      return new Response(null, { status: 204 });
    },
    ...routes,
  });
  return calls;
}

async function pushSwitch(): Promise<HTMLElement> {
  return screen.findByRole("switch", { name: "Push notifications" });
}

describe("Account › Notifications", () => {
  it("opens from the account menu", async () => {
    pushApi();
    const { user, router } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Account: Anna" }));
    await user.click(await screen.findByRole("menuitem", { name: "Notifications" }));

    expect(await screen.findByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    const tabs = screen.getByRole("navigation", { name: "Account sections" });
    expect(within(tabs).getByRole("link", { name: "Notifications" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(router.state.location.pathname).toBe("/account/notifications");
    expect(screen.getByRole("heading", { name: "Push on this device", level: 2 })).toBeVisible();
  });

  it("offers push, off, where the browser would ask first", async () => {
    pushApi();
    renderApp("/account/notifications");

    const toggle = await pushSwitch();
    await waitFor(() => {
      expect(toggle).toBeEnabled();
    });
    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveAccessibleDescription(
      "Turn on to get notifications on this device, even when the app is closed.",
    );
  });

  it("shows push on when the server has this device's subscription", async () => {
    notification.permission = "granted";
    pushManager.current = fakeSubscription(
      "https://fcm.googleapis.com/fcm/send/d",
      currentKey.bytes,
    );
    pushApi({ subscription: { endpoint: "https://fcm.googleapis.com/fcm/send/d" } });
    renderApp("/account/notifications");

    const toggle = await pushSwitch();
    await waitFor(() => {
      expect(toggle).toBeChecked();
    });
    expect(toggle).toBeEnabled();
    expect(toggle).toHaveAccessibleDescription(
      "You get notifications on this device, even when the app is closed.",
    );
  });

  it.each([
    [
      "a browser without push",
      () => {
        vi.stubGlobal("PushManager", undefined);
      },
      "This browser can't show push notifications.",
    ],
    [
      "Safari on an iPhone, before the app is added to the Home Screen",
      () => {
        vi.stubGlobal("PushManager", undefined);
        vi.stubGlobal("Notification", undefined);
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
          "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
        );
      },
      "On iPhone and iPad, push works only in the app added to the Home Screen. In Safari, tap Share, then Add to Home Screen. Open the app from your Home Screen and turn push on there.",
    ],
    [
      "notifications blocked in the browser",
      () => {
        notification.permission = "denied";
      },
      "Notifications are blocked for this app. To allow them, open the site settings in your browser (often under the icon next to the address), allow notifications, then come back here.",
    ],
  ])("can't be turned on in %s, and says why", async (_case, arrange, hint) => {
    arrange();
    pushApi();
    renderApp("/account/notifications");

    const toggle = await pushSwitch();
    await waitFor(() => {
      expect(toggle).toHaveAccessibleDescription(hint);
    });
    expect(toggle).toBeDisabled();
    expect(toggle).not.toBeChecked();
  });

  it("isn't offered on a shared device", async () => {
    pushApi({ sharedDevice: true });
    renderApp("/account/notifications");

    const toggle = await pushSwitch();
    await waitFor(() => {
      expect(toggle).toHaveAccessibleDescription(
        "Push isn't offered on a shared device, because notifications could show on a screen others see.",
      );
    });
    expect(toggle).toBeDisabled();
  });

  it("turns push on: asks, subscribes with the server's key and tells the server", async () => {
    const calls = pushApi();
    const { user } = renderApp("/account/notifications");
    const toggle = await pushSwitch();
    await waitFor(() => {
      expect(toggle).toBeEnabled();
    });

    await user.click(toggle);

    await waitFor(() => {
      expect(toggle).toBeChecked();
    });
    expect(notification.requestPermission).toHaveBeenCalledOnce();
    expect(pushManager.subscribe).toHaveBeenCalledExactlyOnceWith({
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array(currentKey.bytes),
    });
    const put = calls.find((call) => call.method === "PUT" && call.path === subscriptionUrl);
    expect(put?.body).toEqual({
      endpoint: "https://fcm.googleapis.com/fcm/send/device-1",
      expirationTime: null,
      keys: { p256dh: "BPublicKey", auth: "secret" },
    });
    expect(put?.headers.get("X-NHA-Request")).toBe("1");
  });

  it("says so when the member doesn't allow notifications", async () => {
    notification.answer = "default";
    const calls = pushApi();
    const { user } = renderApp("/account/notifications");
    const toggle = await pushSwitch();
    await waitFor(() => {
      expect(toggle).toBeEnabled();
    });

    await user.click(toggle);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Notifications weren't allowed. Turn the switch on again and choose Allow.",
    );
    expect(toggle).not.toBeChecked();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
  });

  it("drops the subscription again when the server refuses its push service", async () => {
    pushApi(
      {},
      { [`PUT ${subscriptionUrl}`]: () => problem(problemTypes.pushServiceNotAllowed, 422) },
    );
    const { user } = renderApp("/account/notifications");
    const toggle = await pushSwitch();
    await waitFor(() => {
      expect(toggle).toBeEnabled();
    });

    await user.click(toggle);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The app can't send notifications through this browser's push service. Try another browser.",
    );
    expect(toggle).not.toBeChecked();
    expect(pushManager.current).toBeNull();
  });

  it("turns push off: the browser drops the subscription, then the server", async () => {
    notification.permission = "granted";
    const subscription = fakeSubscription(
      "https://fcm.googleapis.com/fcm/send/d",
      currentKey.bytes,
    );
    pushManager.current = subscription;
    const calls = pushApi({ subscription: { endpoint: subscription.endpoint } });
    const { user } = renderApp("/account/notifications");
    const toggle = await pushSwitch();
    await waitFor(() => {
      expect(toggle).toBeChecked();
    });

    await user.click(toggle);

    await waitFor(() => {
      expect(toggle).not.toBeChecked();
    });
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
    expect(calls.some((call) => call.method === "DELETE" && call.path === subscriptionUrl)).toBe(
      true,
    );
  });
});

describe("reconcile", () => {
  beforeEach(() => {
    notification.permission = "granted";
  });

  it("drops both subscriptions when the server's is for another endpoint", async () => {
    const stale = fakeSubscription("https://fcm.googleapis.com/fcm/send/old", currentKey.bytes);
    pushManager.current = stale;
    const calls = pushApi({
      subscription: { endpoint: "https://fcm.googleapis.com/fcm/send/new" },
    });

    await reconcile();

    expect(stale.unsubscribe).toHaveBeenCalledOnce();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
    expect(calls.some((call) => call.method === "DELETE" && call.path === subscriptionUrl)).toBe(
      true,
    );
  });

  it("drops a subscription when the server has none", async () => {
    const stale = fakeSubscription("https://fcm.googleapis.com/fcm/send/old", currentKey.bytes);
    pushManager.current = stale;
    const calls = pushApi();

    await reconcile();

    expect(stale.unsubscribe).toHaveBeenCalledOnce();
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it("drops the server's subscription when the browser has none", async () => {
    const calls = pushApi({ subscription: { endpoint: "https://fcm.googleapis.com/fcm/send/d" } });

    await reconcile();

    expect(calls.some((call) => call.method === "DELETE" && call.path === subscriptionUrl)).toBe(
      true,
    );
  });

  it("waits for a turn-on still telling the server, and keeps its subscription", async () => {
    let serverEndpoint: string | null = null;
    const put: { answer?: () => void } = {};
    const calls = pushApi(
      {},
      {
        [`GET ${pushUrl}`]: (): WebPush => ({
          vapidPublicKey: currentKey.text,
          sharedDevice: false,
          subscription: serverEndpoint === null ? null : { endpoint: serverEndpoint },
        }),
        [`PUT ${subscriptionUrl}`]: (call) =>
          new Promise<Response>((resolve) => {
            put.answer = () => {
              serverEndpoint = pushSubscriptionSchema.parse(call.body).endpoint;
              resolve(new Response(null, { status: 204 }));
            };
          }),
      },
    );
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a fake of the parts it uses.
    const turningOn = turnOn(registration as unknown as ServiceWorkerRegistration, currentKey.text);
    const reconciling = reconcile();
    await waitFor(() => {
      expect(calls.some((call) => call.method === "PUT")).toBe(true);
    });
    put.answer?.();
    await Promise.all([turningOn, reconciling]);

    expect(pushManager.current?.unsubscribe).not.toHaveBeenCalled();
    expect(serverEndpoint).toBe(pushManager.current?.endpoint);
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it("subscribes again when the server's key changed, and tells the server", async () => {
    const earlier = fakeSubscription("https://fcm.googleapis.com/fcm/send/d", earlierKey.bytes);
    pushManager.current = earlier;
    const calls = pushApi({ subscription: { endpoint: earlier.endpoint } });

    await reconcile();

    expect(earlier.unsubscribe).toHaveBeenCalledOnce();
    expect(pushManager.subscribe).toHaveBeenCalledExactlyOnceWith({
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array(currentKey.bytes),
    });
    const put = calls.find((call) => call.method === "PUT" && call.path === subscriptionUrl);
    expect(put?.body).toMatchObject({ endpoint: "https://fcm.googleapis.com/fcm/send/device-1" });
  });

  it("leaves a subscription in step with the server as it is", async () => {
    const current = fakeSubscription("https://fcm.googleapis.com/fcm/send/d", currentKey.bytes);
    pushManager.current = current;
    pushApi({ subscription: { endpoint: current.endpoint } });

    await reconcile();

    expect(current.unsubscribe).not.toHaveBeenCalled();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it("never throws, offline included", async () => {
    pushManager.current = fakeSubscription(
      "https://fcm.googleapis.com/fcm/send/d",
      currentKey.bytes,
    );
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));

    await expect(reconcile()).resolves.toBeUndefined();
  });
});
