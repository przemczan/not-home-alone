import type { ResolvedLink } from "@nothomealone/contracts";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, it } from "vitest";
import { i18n } from "./i18n.ts";
import { ModuleLink, useModuleLinkLabel } from "./module-link.tsx";

afterEach(async () => {
  await i18n.changeLanguage("pl");
});

function Label({ link }: { readonly link: ResolvedLink }) {
  return <p data-testid="label">{useModuleLinkLabel(link)}</p>;
}

async function show(link: ResolvedLink, language: "en" | "pl", label = false) {
  await i18n.changeLanguage(language);
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (label ? <Label link={link} /> : <ModuleLink link={link} />),
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  render(
    <I18nextProvider i18n={i18n}>
      <RouterProvider router={router} />
    </I18nextProvider>,
  );
}

const available: ResolvedLink = {
  state: "available",
  module: "notes",
  itemId: "n1",
  title: "Pasta night",
  path: "/notes/n1",
};

describe("ModuleLink", () => {
  it("shows an available link as a router link with the title and module name", async () => {
    await show(available, "en");
    const link = await screen.findByRole("link");
    expect(link.getAttribute("href")).toBe("/notes/n1");
    expect(link.textContent).toContain("Pasta night");
    expect(link.textContent).toContain(i18n.t("notes:name", { lng: "en" }));
  });

  it("says Untitled in English for an empty title", async () => {
    await show({ ...available, title: "" }, "en");
    expect((await screen.findByRole("link")).textContent).toContain("Untitled");
  });

  it("says Bez tytułu in Polish", async () => {
    await show({ ...available, title: "" }, "pl");
    expect((await screen.findByRole("link")).textContent).toContain("Bez tytułu");
  });

  it("says a module is switched off in English, with no link", async () => {
    await show({ state: "switched-off", module: "notes" }, "en");
    expect(
      await screen.findByText(`${i18n.t("notes:name", { lng: "en" })} is switched off`),
    ).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says Niedostępne in Polish for a link that is not available", async () => {
    await show({ state: "not-available", module: "notes" }, "pl");
    expect(await screen.findByText("Niedostępne")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("never shows a path that leaves the app as a link", async () => {
    await show({ ...available, path: "//evil.example" }, "en");
    expect(await screen.findByText("Not available")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByText("Pasta night")).toBeNull();
  });
});

describe("useModuleLinkLabel", () => {
  it("gives the title, or the state's text", async () => {
    await show(available, "en", true);
    expect((await screen.findByTestId("label")).textContent).toBe("Pasta night");
  });

  it("gives Not available for an unsafe path", async () => {
    await show({ ...available, path: "javascript:alert(1)" }, "en", true);
    expect((await screen.findByTestId("label")).textContent).toBe("Not available");
  });
});
