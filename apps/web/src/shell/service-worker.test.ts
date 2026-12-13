import { afterEach, describe, expect, it, vi } from "vitest";

/** A container with only what registering calls: register(), and update() on its registration. */
function fakeContainer() {
  const registration = { update: vi.fn<() => Promise<void>>(() => Promise.resolve()) };
  const register = vi.fn<() => Promise<typeof registration>>(() => Promise.resolve(registration));
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a fake of the parts it uses.
  const container = { register } as unknown as ServiceWorkerContainer;
  return { registration, register, container };
}

function showTab(state: DocumentVisibilityState): void {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("registerServiceWorker", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("registers the worker for the whole app, fetched past the HTTP cache, once", async () => {
    const { registerServiceWorker, serviceWorkerRegistration } =
      await import("./service-worker.ts");
    const { registration, register, container } = fakeContainer();

    expect(serviceWorkerRegistration()).toBeUndefined();
    await expect(registerServiceWorker(container)).resolves.toBe(registration);
    await registerServiceWorker(container);

    expect(register).toHaveBeenCalledExactlyOnceWith("/service-worker.js", {
      scope: "/",
      updateViaCache: "none",
    });
    await expect(serviceWorkerRegistration()).resolves.toBe(registration);
  });

  it("checks for a new worker on load, and whenever the tab is shown again", async () => {
    const { registerServiceWorker } = await import("./service-worker.ts");
    const { registration, container } = fakeContainer();
    await registerServiceWorker(container);
    expect(registration.update).toHaveBeenCalledOnce();

    showTab("hidden");
    expect(registration.update).toHaveBeenCalledOnce();
    showTab("visible");
    expect(registration.update).toHaveBeenCalledTimes(2);
  });
});

/** A container that only passes on messages, as from the worker. */
function fakeMessages() {
  const target = new EventTarget();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a fake of the parts it uses.
  const container = target as unknown as ServiceWorkerContainer;
  const send = (data: unknown) => target.dispatchEvent(new MessageEvent("message", { data }));
  return { container, send };
}

describe("routeLinksFromServiceWorker", () => {
  it("opens the link a tapped notification asks for, a path of this app only", async () => {
    const { routeLinksFromServiceWorker } = await import("./service-worker.ts");
    const { container, send } = fakeMessages();
    const open = vi.fn<(path: string) => void>();
    const stop = routeLinksFromServiceWorker(open, container);

    send({ type: "open-link", link: "/shopping-list/lists/1" });
    send({ type: "open-link", link: "/" });
    send({ type: "open-link", link: "//elsewhere.example/" });
    send({ type: "open-link", link: "https://elsewhere.example/" });
    send({ type: "other", link: "/members" });
    send("open-link");
    stop();
    send({ type: "open-link", link: "/members" });

    expect(open.mock.calls).toEqual([["/shopping-list/lists/1"], ["/"]]);
  });
});
