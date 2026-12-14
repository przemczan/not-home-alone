// oxlint-disable-next-line import/no-unassigned-import -- first, before any module makes a schema.
import "./zod-without-eval.ts";
import { applyInitialTheme } from "@nothomealone/design-system";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { restoreOfflineCopy, startOfflineCopy } from "./api/offline/offline-copy.ts";
import { router } from "./router.tsx";
import { i18n } from "./shell/i18n.ts";
import { queryClient } from "./shell/query-client.ts";
import { registerServiceWorker, routeLinksFromServiceWorker } from "./shell/service-worker.ts";
// oxlint-disable-next-line import/no-unassigned-import -- a stylesheet is imported for its effect.
import "./main.css";

const root = document.getElementById("root");
if (root === null) throw new Error("index.html has no #root element.");

// Before the first render, so the page never flashes the other theme.
applyInitialTheme();
// The shopping list's offline copy goes in first, so a page opened without a signal shows it; the
// first render waits for it at most 300 ms.
await restoreOfflineCopy(queryClient, { timeoutMs: 300 });
startOfflineCopy(queryClient);
createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>
  </StrictMode>,
);

// Only the build has a service worker; in dev it would cache what Vite serves fresh.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  routeLinksFromServiceWorker((path) => {
    void router.navigate({ href: path });
  });
  registerServiceWorker().catch((error: unknown) => {
    // The app works without it, only not offline.
    console.warn("The service worker didn't register.", error);
  });
}
