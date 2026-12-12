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
