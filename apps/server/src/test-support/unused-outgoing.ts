import type { ModuleSeals } from "../platform/modules/index.ts";
import type { OutgoingFetch } from "../platform/outgoing-requests/outgoing-fetch.ts";
import type { OutgoingRequests } from "../platform/outgoing-requests/outgoing-request.ts";

/** An outgoing fetch for a module test that fetches nothing: any call fails. */
export const unusedOutgoingFetch: OutgoingFetch = {
  fetchableUrl: () => {
    throw new Error("This test fetches nothing");
  },
  fetch: () => Promise.reject(new Error("This test fetches nothing")),
};

/** An outgoing fetch for a whole app's tests: takes any https or webcal link and reaches nothing. */
export const unreachableOutgoingFetch: OutgoingFetch = {
  fetchableUrl: (link) => {
    const address = link.replace(/^webcal:\/\//i, "https://");
    return /^https:\/\//i.test(address) && URL.canParse(address) ? new URL(address) : undefined;
  },
  fetch: () => Promise.resolve({ kind: "failed", reason: "unreachable" }),
};

/** Outgoing requests for a whole app's tests: they reach nothing. */
export const unreachableOutgoingRequests: OutgoingRequests = {
  send: () => Promise.resolve({ kind: "failed", reason: "unreachable" }),
  sendForStatus: () => Promise.resolve({ kind: "failed", reason: "unreachable" }),
};

/** Seals for a module test that seals nothing. */
export const unusedSeals: ModuleSeals = {
  of: () => ({
    seal: () => {
      throw new Error("This test seals nothing");
    },
    open: () => {
      throw new Error("This test opens nothing");
    },
  }),
};
