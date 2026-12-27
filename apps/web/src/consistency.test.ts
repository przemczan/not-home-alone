import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The consistency rules a source file can show (docs/design-system/research/remaining-screens.html
 * › The consistency pass): every route page renders PageLayout and PageHeader, and `<form` appears
 * only where a form may sit outside a FormDialog. Each allowlist entry carries its reason, so adding
 * one is a visible choice.
 */

const SOURCE = dirname(fileURLToPath(import.meta.url));

/** Every `.tsx` file under `apps/web/src` but the tests, by its path from there, with `/`. */
function sourceFiles(directory = ""): string[] {
  return readdirSync(join(SOURCE, directory), { withFileTypes: true }).flatMap((entry) => {
    const path = directory === "" ? entry.name : `${directory}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });
}

function read(path: string): string {
  return readFileSync(join(SOURCE, path), "utf8");
}

/** Whether the source renders the component as JSX. */
function renders(source: string, component: string): boolean {
  return new RegExp(`<${component}[\\s/>]`).test(source);
}

/** The components the source imports from its own modules, by local name, to the file's path. */
function relativeImports(source: string, from: string): Map<string, string> {
  const imports = new Map<string, string>();
  for (const [, names = "", specifier = ""] of source.matchAll(
    /import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*"(\.{1,2}\/[^"]+)"/g,
  )) {
    const path = posix.normalize(posix.join(posix.dirname(from), specifier));
    for (const name of names.split(",")) {
      const local = name
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/)
        .at(-1);
      if (local !== undefined && local !== "") imports.set(local, path);
    }
  }
  return imports;
}

/** The layouts a page may render PageLayout and PageHeader through. */
const knownLayouts: Readonly<Record<string, string>> = {
  "shell/page-message.tsx": "PageMessage, the frame of Not found, Not available and Switched off",
};

/** Parts a page may render its PageHeader through; each must render PageHeader itself. */
const knownHeaders: Readonly<Record<string, string>> = {
  "surfaces/rewards/rewards-parts.tsx":
    "RewardsHeader, the one header of Rewards and Points, with their tabs",
  "surfaces/location/location-header.tsx":
    "LocationHeader, the one header of the map and sharing, with their tabs",
};

/** Pages without PageLayout, which render SignedOutCard in the standalone signed-out frame. */
const signedOutPages: Readonly<Record<string, string>> = {
  "surfaces/sign-in/sign-in-page.tsx": "signed out: the sign-in card",
  "surfaces/setup/setup-page.tsx": "signed out: setting up the instance's first admin",
  "surfaces/join/join-page.tsx": "signed out: joining the family with an invitation",
  "surfaces/confirm-email/confirm-email-page.tsx":
    "signed in or out, standalone: opening an email confirmation link",
  "surfaces/account/new-password-page.tsx":
    "the one-time-password guard's card, before the member may use anything else",
  "surfaces/app-sign-in/app-sign-in-page.tsx":
    "signed in, standalone: confirming the native app's sign-in, opened from the app",
  "surfaces/connect-assistant/connect-assistant-page.tsx":
    "signed in, standalone: letting an assistant connect, opened from the assistant",
};

const settingsTab = "a child route of SettingsLayout (settings-layout.tsx), the frame of every tab";
const accountTab = "a child route of AccountLayout (account-layout.tsx), the frame of every tab";

/** Route pages that render no PageLayout of their own. */
const withoutPageLayout: Readonly<Record<string, string>> = {
  "surfaces/chat/conversation-page.tsx":
    "a child route of ChatLayout (chat-layout.tsx), whose PageLayout fill frames the list and the conversation",
  "surfaces/settings/modules-settings-page.tsx": settingsTab,
  "surfaces/settings/family-settings-page.tsx": settingsTab,
  "surfaces/settings/files-settings-page.tsx": settingsTab,
  "surfaces/settings/email-settings-page.tsx": settingsTab,
  "surfaces/settings/backups-settings-page.tsx": settingsTab,
  "surfaces/settings/updates-settings-page.tsx": settingsTab,
  "surfaces/settings/sign-in-settings-page.tsx": settingsTab,
  "surfaces/settings/integrations/integrations-settings-page.tsx": settingsTab,
  "surfaces/settings/audit-log-settings-page.tsx": settingsTab,
  "surfaces/account/profile-page.tsx": accountTab,
  "surfaces/account/sign-in-methods/sign-in-methods-page.tsx": accountTab,
  "surfaces/account/notifications-page.tsx": accountTab,
  "surfaces/account/sign-in-history-page.tsx": accountTab,
  "surfaces/account/sessions-page.tsx": accountTab,
  "surfaces/account/assistants/assistants-page.tsx": accountTab,
};

/** Route pages with PageLayout but no PageHeader. */
const withoutPageHeader: Readonly<Record<string, string>> = {};

/** Route components in router.tsx and the surfaces that are frames around pages, not pages. */
const routeFrames: Readonly<Record<string, string>> = {
  "shell/root-layout.tsx": "the root route's frame around every page",
  "shell/module-gate.tsx":
    "the frame of each module's routes, which shows why a module can't be used",
};

/** Route modules not named `*-page.tsx`, checked as pages all the same. */
const routeModulesNotNamedPage: Readonly<Record<string, string>> = {
  "shell/not-found.tsx": "the root route's not-found page, rendered through PageMessage",
  "surfaces/notes/note-history.tsx": "a note's history and its versions, NoteHistoryPage",
  "surfaces/chat/chat-layout.tsx":
    "Chat's layout route: the list, and the open conversation beside it from 768px",
  "surfaces/settings/settings-layout.tsx": "the layout route of the Settings tabs",
  "surfaces/account/account-layout.tsx": "the layout route of the Account tabs",
};

/**
 * Whether the file renders the component, itself or through a known layout or header part, or
 * through another route page it renders (as New event renders the calendar under its dialog).
 */
function provides(path: string, component: string, seen = new Set<string>()): boolean {
  if (seen.has(path)) return false;
  seen.add(path);
  const source = read(path);
  if (renders(source, component)) return true;
  for (const [name, imported] of relativeImports(source, path)) {
    if (!renders(source, name)) continue;
    const followed =
      imported in knownLayouts ||
      imported in knownHeaders ||
      imported.endsWith("-page.tsx") ||
      imported in routeModulesNotNamedPage;
    if (followed && provides(imported, component, seen)) return true;
  }
  return false;
}

const files = sourceFiles();
const routeFiles = [
  "router.tsx",
  ...files.filter((path) => /^surfaces\/[^/]+\/[^/]+-surface\.tsx$/.test(path)),
];

/** The files of every component router.tsx and the surfaces' routes render. */
function routeModules(): Set<string> {
  const modules = new Set<string>();
  for (const path of routeFiles) {
    const source = read(path);
    const asComponent = new Set(
      [...source.matchAll(/[cC]omponent:\s*([A-Z]\w*)/g)].map(([, name = ""]) => name),
    );
    for (const [name, imported] of relativeImports(source, path)) {
      if (renders(source, name) || asComponent.has(name)) modules.add(imported);
    }
  }
  return modules;
}

const pages = [
  ...files.filter((path) => path.startsWith("surfaces/") && path.endsWith("-page.tsx")),
  ...Object.keys(routeModulesNotNamedPage),
];

describe("matchers", () => {
  it("finds rendered components and relative imports", () => {
    const source = `import { A, type B, C as D } from "../x/y.tsx";\nconst e = <D prop />;`;
    expect(renders(source, "D")).toBe(true);
    expect(renders(source, "A")).toBe(false);
    expect(renders("<PageLayoutish>", "PageLayout")).toBe(false);
    expect(relativeImports(source, "surfaces/z/z-page.tsx")).toEqual(
      new Map([
        ["A", "surfaces/x/y.tsx"],
        ["B", "surfaces/x/y.tsx"],
        ["D", "surfaces/x/y.tsx"],
      ]),
    );
    expect(renders(`<form onSubmit={submit}>`, "form")).toBe(true);
    expect(renders(`<formField />`, "form")).toBe(false);
  });
});

describe("every route page renders PageLayout and PageHeader", () => {
  it("finds the pages and the routes", () => {
    expect(pages.length).toBeGreaterThan(30);
    expect(routeFiles.length).toBeGreaterThan(1);
  });

  it("checks every module a route renders as a page", () => {
    const missed = [...routeModules()].filter(
      (path) => !(path in routeFrames) && !pages.includes(path),
    );
    expect(missed, "route modules neither *-page.tsx nor in routeModulesNotNamedPage").toEqual([]);
    const stale = Object.keys(routeModulesNotNamedPage).filter((path) => !routeModules().has(path));
    expect(stale, "routeModulesNotNamedPage entries no route renders").toEqual([]);
  });

  it.each(Object.keys(knownLayouts))("%s renders PageLayout and PageHeader", (path) => {
    const source = read(path);
    expect(renders(source, "PageLayout")).toBe(true);
    expect(renders(source, "PageHeader")).toBe(true);
  });

  it.each(Object.keys(knownHeaders))("%s renders PageHeader", (path) => {
    expect(renders(read(path), "PageHeader")).toBe(true);
  });

  it.each(Object.keys(signedOutPages))("%s, signed out, renders SignedOutCard", (path) => {
    expect(renders(read(path), "SignedOutCard")).toBe(true);
  });

  it("names only files that exist in its allowlists", () => {
    const listed = [
      ...Object.keys(signedOutPages),
      ...Object.keys(withoutPageLayout),
      ...Object.keys(withoutPageHeader),
    ];
    expect(listed.filter((path) => !pages.includes(path))).toEqual([]);
  });

  const framed = pages.filter((path) => !(path in signedOutPages) && !(path in withoutPageLayout));

  it.each(framed)("%s renders PageLayout", (path) => {
    expect(provides(path, "PageLayout")).toBe(true);
  });

  it.each(framed.filter((path) => !(path in withoutPageHeader)))(
    "%s renders PageHeader",
    (path) => {
      expect(provides(path, "PageHeader")).toBe(true);
    },
  );
});

/** Files whose `<form` sits outside a FormDialog, each with why it may. */
const formsAllowed: Readonly<Record<string, string>> = {
  "shell/signed-out-card.tsx": "the signed-out cards' form: sign-in, setup, join and new password",
  "shell/profile/profile-form.tsx": "Account › Profile's Details card, which saves on its own",
  "shell/settings-form-section.tsx": "a Settings card that saves on its own",
  "surfaces/location/map-file-sections.tsx":
    "the map area picker in Location settings, which measures the area on Enter",
  "surfaces/location/place-form-page.tsx":
    "a place's name and radius beside the map its pin is dropped on, which is the page itself",
  "surfaces/account/notification-settings-sections.tsx":
    "the Quiet hours card, which saves on its own",
  "surfaces/calendar/reminder-settings-section.tsx":
    "the default calendar reminders card in Account › Notifications, which saves on its own",
  "surfaces/tasks/reminder-setting-section.tsx":
    "the task reminder card in Account › Notifications, which saves on its own",
  "surfaces/members/permissions-section.tsx":
    "a member's Permissions card, which saves the changed modules on its own",
  "surfaces/shopping-list/quick-add.tsx": "the shopping list's quick-add, a frequent inline action",
  "surfaces/chat/composer.tsx": "the chat composer, a frequent inline action",
  "surfaces/chat/message-list.tsx":
    "editing a message in place in the conversation, as the composer writes it",
  "surfaces/notes/note-page.tsx": "the note editor, which is the page itself",
  "surfaces/notes/new-note-page.tsx":
    "a new note's full-page draft editor, which is the page itself",
  "surfaces/settings/audit-log-settings-page.tsx":
    "the audit log's filter bar over its events, not a form that saves",
  "surfaces/settings/email-settings-page.tsx":
    "Settings › Email's Test email card, which sends one email and saves nothing",
};

describe("<form appears only where a form may sit outside a FormDialog", () => {
  const withForm = files.filter((path) => renders(read(path), "form"));

  it("finds the forms", () => {
    expect(withForm.length).toBeGreaterThan(0);
  });

  it("allows each one", () => {
    const unexpected = withForm.filter(
      (path) =>
        !(path in formsAllowed) && !(path in signedOutPages) && !renders(read(path), "FormDialog"),
    );
    expect(
      unexpected,
      "a form outside FormDialog: use FormDialog, or allow it with a reason",
    ).toEqual([]);
  });

  it("allows only files that still have a form", () => {
    expect(Object.keys(formsAllowed).filter((path) => !withForm.includes(path))).toEqual([]);
  });
});
