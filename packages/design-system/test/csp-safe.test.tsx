/**
 * Every component and layout the package exports renders under the production CSP
 * (`style-src 'self'`, no inline script, nothing loaded from another origin): no `<style>`,
 * `<script>`, `<link>` or `<iframe>` is put on the page, an inline `style` only sets custom
 * properties (`--*`, read by the compiled classes) or, inside CalendarView, FullCalendar's
 * positions and sizes, and no `src`/`href` leaves the origin.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { userEvent, type UserEvent } from "@testing-library/user-event";
import { useState } from "react";
import type * as React from "react";
import { describe, expect, it } from "vitest";
import * as designSystem from "../src/index.ts";
import {
  Alert,
  AppShell,
  AuthLayout,
  Avatar,
  AvatarStack,
  Badge,
  Breadcrumbs,
  Button,
  ButtonLink,
  CalendarView,
  Card,
  Checkbox,
  CodeInput,
  Combobox,
  CommentList,
  CopyField,
  DataTable,
  DescriptionList,
  Dialog,
  Disclosure,
  Drawer,
  DropZone,
  EmptyState,
  Field,
  Icon,
  IconButton,
  IconButtonLink,
  ImageViewer,
  Input,
  Logo,
  MarkdownEditor,
  MarkdownView,
  MentionInput,
  MentionText,
  MentionTextarea,
  Menu,
  MessageAttachment,
  MessageBubble,
  MessageQuote,
  PageHeader,
  Pagination,
  PasswordInput,
  ProgressBar,
  QrCodePanel,
  Radio,
  ReactionChips,
  ReactionPicker,
  RadioGroup,
  SegmentedControl,
  Select,
  SelectMenu,
  Sidebar,
  Switch,
  TabPanel,
  Tabs,
  Tag,
  Textarea,
  Timeline,
  Toast,
  ToastProvider,
  Tooltip,
  Topbar,
  UploadQueue,
  useToast,
  Wordmark,
  type CalendarViewEvent,
  type CalendarViewLabels,
  type MentionValue,
  type MenuItem,
  type SidebarSection,
} from "../src/index.ts";

interface Case {
  readonly element: React.ReactElement;
  /** Opens what the component shows only on interaction (a popover). */
  readonly interact?: (user: UserEvent) => Promise<void>;
}

const menuItems: MenuItem[] = [
  { heading: "Row" },
  { label: "Edit", icon: <Icon name="files" size={14} />, shortcut: "E" },
  { divider: true },
  { label: "Delete", danger: true },
];
const sections: SidebarSection[] = [
  {
    title: "Main",
    items: [
      { id: "files", label: "Files", icon: "files", href: "/files", badge: 3 },
      { id: "users", label: "Users", icon: "users" },
    ],
  },
];
const account = { name: "Ada Lovelace", items: [{ label: "Sign out" }] };
/** A day with more events than the month shows, so the "+2 more" popover can open. */
const calendarEvents: CalendarViewEvent[] = [
  ...Array.from({ length: 5 }, (_, index) => ({
    id: `party_${index}`,
    title: `Party ${index}`,
    start: "2026-12-16",
    end: "2026-12-17",
    allDay: true,
    colour: "blue" as const,
    dots: ["blue" as const],
    private: false,
  })),
  {
    id: "dentist",
    title: "Dentist",
    start: "2026-12-14T09:00",
    end: "2026-12-14T10:00",
    allDay: false,
    colour: "teal",
    dots: ["teal"],
    private: true,
  },
];
const calendarLabels: CalendarViewLabels = {
  allDay: "All day",
  more: (count) => `+${count} more`,
  noEvents: "Nothing planned",
  private: "Private",
  close: "Close",
  timed: "Timed",
  week: "Week",
  events: "Events",
};

/** A MentionTextarea whose value it keeps, so typing `@` opens its list. */
function MentionTextareaHarness() {
  const [value, setValue] = useState<MentionValue>({ text: "", mentions: [] });
  return (
    <MentionTextarea
      label="Message"
      listLabel="Members"
      value={value}
      onValueChange={setValue}
      candidates={[
        { memberId: "m_1", name: "Ada Lovelace", color: "teal" },
        { memberId: "m_2", name: "Grace Hopper", avatarUrl: "/avatar.png" },
      ]}
    />
  );
}

const reactionOptions = [
  { emoji: "👍", name: "Thumbs up" },
  { emoji: "❤️", name: "Red heart" },
];

function ShowToast() {
  const toast = useToast();
  return (
    <button
      type="button"
      onClick={() =>
        toast.show({
          tone: "success",
          title: "Session signed out",
          action: <Button>Undo</Button>,
        })
      }
    >
      Show toast
    </button>
  );
}

/** One case per exported component: a new export fails the test below until it is added here. */
const cases: Readonly<Record<string, Case>> = {
  Logo: { element: <Logo /> },
  Wordmark: { element: <Wordmark /> },
  Avatar: { element: <Avatar name="Ada Lovelace" src="/avatar.png" /> },
  AvatarStack: {
    element: (
      <AvatarStack
        label="Seen by Ada, Ben"
        members={[
          { id: "1", name: "Ada", src: "/avatar.png", color: "teal" },
          { id: "2", name: "Ben" },
        ]}
        max={1}
      />
    ),
  },
  Badge: { element: <Badge dot>Active</Badge> },
  Breadcrumbs: {
    element: <Breadcrumbs items={[{ label: "Admin", href: "/admin" }, { label: "Users" }]} />,
  },
  Button: {
    element: (
      <Button iconLeft={<Icon name="files" />} loading>
        Save
      </Button>
    ),
  },
  ButtonLink: {
    element: (
      <ButtonLink href="/download" download iconLeft={<Icon name="download" />}>
        Download
      </ButtonLink>
    ),
  },
  CalendarView: {
    element: (
      <>
        <CalendarView
          view="month"
          date="2026-12-14"
          now="2026-12-14T10:30"
          locale="en"
          labels={calendarLabels}
          events={calendarEvents}
          onRangeChange={() => undefined}
          onEventOpen={() => undefined}
          onSlotPick={() => undefined}
        />
        <CalendarView
          view="week"
          date="2026-12-14"
          now="2026-12-14T10:30"
          locale="en"
          labels={calendarLabels}
          events={calendarEvents}
          onRangeChange={() => undefined}
          onEventOpen={() => undefined}
        />
        <CalendarView
          view="list"
          date="2026-12-14"
          now="2026-12-14T10:30"
          locale="en"
          labels={calendarLabels}
          events={calendarEvents}
          onRangeChange={() => undefined}
          onEventOpen={() => undefined}
        />
        <CalendarView
          view="month"
          compact
          date="2026-12-14"
          now="2026-12-14T10:30"
          locale="en"
          labels={calendarLabels}
          events={calendarEvents}
          onRangeChange={() => undefined}
          onEventOpen={() => undefined}
          onDayPick={() => undefined}
        />
      </>
    ),
    interact: async (user) => {
      // The month's "+2 more", which opens the day's popover.
      await user.click(screen.getAllByRole("button", { name: "+2 more" })[0]!);
    },
  },
  Card: {
    element: (
      <Card title="Title" subtitle="Subtitle" actions={<Button>Act</Button>} footer="Footer">
        Body
      </Card>
    ),
  },
  Checkbox: {
    element: <Checkbox label="Remember me" description="On this device" indeterminate />,
  },
  CodeInput: {
    element: (
      <CodeInput
        label="Authenticator code"
        value="12"
        onChange={() => undefined}
        hint="From your app"
      />
    ),
    interact: async (user) => {
      await user.type(screen.getByRole("textbox", { name: "Digit 3 of 6" }), "3");
    },
  },
  CommentList: {
    element: (
      <CommentList
        items={[
          {
            id: "c_1",
            author: { name: "Ada Lovelace", color: "teal" },
            time: "14:02",
            dateTime: "2026-10-20T14:02:00Z",
            segments: [
              { kind: "mention", memberId: "m_1" },
              { kind: "text", text: " can you take this?" },
            ],
            canDelete: true,
          },
          {
            id: "c_2",
            author: { name: "Grace Hopper", avatarUrl: "/avatar.png" },
            time: "14:05",
            dateTime: "2026-10-20T14:05:00Z",
            segments: [{ kind: "text", text: "Yes" }],
            canDelete: false,
          },
        ]}
        resolveMention={() => "Grace Hopper"}
        unknownMentionLabel="Unknown member"
        onDelete={() => undefined}
        deleteLabel="Delete comment"
        emptyText="No comments yet."
      />
    ),
  },
  CopyField: {
    element: <CopyField label="Command" value="npx create-vite@latest my-app" />,
    interact: async (user) => {
      await user.click(screen.getByRole("button", { name: "Copy command" }));
    },
  },
  Disclosure: {
    element: <Disclosure title="How to set this up">Steps</Disclosure>,
    interact: async (user) => {
      await user.click(screen.getByText("How to set this up"));
    },
  },
  Field: {
    element: (
      <Field label="Name" hint="Your full name" required>
        <input />
      </Field>
    ),
  },
  Combobox: {
    element: (
      <Combobox
        label="Folder"
        value="ho"
        onChange={() => undefined}
        options={[{ value: "homes" }, { value: "hosts" }]}
        onSelect={() => undefined}
        loading
      />
    ),
    interact: async (user) => {
      await user.click(screen.getByRole("combobox", { name: "Folder" }));
      await user.keyboard("{ArrowDown}");
      expect(screen.getByRole("listbox")).toBeTruthy();
    },
  },
  Icon: { element: <Icon name="files" /> },
  IconButton: { element: <IconButton icon={<Icon name="files" />} label="Files" /> },
  IconButtonLink: {
    element: (
      <IconButtonLink href="/download" download icon={<Icon name="download" />} label="Download" />
    ),
  },
  Input: {
    element: <Input label="Email" error="Required" iconLeft={<Icon name="files" />} suffix="@" />,
  },
  MentionInput: {
    element: (
      <MentionInput
        label="Comment"
        submitLabel="Comment"
        candidates={[
          { memberId: "m_1", name: "Ada Lovelace", color: "teal" },
          { memberId: "m_2", name: "Grace Hopper", avatarUrl: "/avatar.png" },
        ]}
        onSubmit={() => Promise.resolve()}
      />
    ),
    interact: async (user) => {
      await user.type(screen.getByRole("combobox", { name: "Comment" }), "@");
      expect(screen.getAllByRole("option")).toHaveLength(2);
    },
  },
  MentionText: {
    element: (
      <p>
        <MentionText
          segments={[
            { kind: "mention", memberId: "m_1" },
            { kind: "text", text: " can you take this?" },
          ]}
          resolveMention={() => "Ada Lovelace"}
          unknownMentionLabel="Unknown member"
          selfMemberId="m_1"
        />
      </p>
    ),
  },
  MentionTextarea: {
    element: <MentionTextareaHarness />,
    interact: async (user) => {
      await user.type(screen.getByRole("combobox", { name: "Message" }), "@");
      expect(screen.getAllByRole("option")).toHaveLength(2);
    },
  },
  MessageQuote: {
    element: (
      <>
        <MessageQuote author="Ada Lovelace">On my way</MessageQuote>
        <MessageQuote
          author="Grace Hopper"
          tone="on-accent"
          onClick={() => undefined}
          label="Go to Grace Hopper's message"
        >
          Home soon
        </MessageQuote>
      </>
    ),
  },
  ReactionChips: {
    element: (
      <ReactionChips
        label="Reactions"
        chips={[
          {
            emoji: "👍",
            count: 2,
            pressed: true,
            label: "Thumbs up: you and Ada",
            tooltip: "You, Ada",
          },
          { emoji: "❤️", count: 1, pressed: false, label: "Red heart: Grace", tooltip: "Grace" },
        ]}
        onToggle={() => undefined}
        add={<IconButton label="Add reaction" icon={<Icon name="smile-plus" />} />}
      />
    ),
    interact: async (user) => {
      await user.hover(screen.getByRole("button", { name: "Red heart: Grace" }));
      expect(screen.getByRole("tooltip")).toBeTruthy();
    },
  },
  ReactionPicker: {
    element: (
      <ReactionPicker
        triggerLabel="Add reaction"
        title="Reactions"
        moreLabel="More reactions"
        quick={reactionOptions}
        groups={[{ label: "Smileys", options: reactionOptions }]}
        selected={new Set(["👍"])}
        onPick={() => undefined}
        presentation="popover"
      />
    ),
    interact: async (user) => {
      await user.click(screen.getByRole("button", { name: "Add reaction" }));
      await user.click(screen.getByRole("button", { name: "More reactions" }));
      expect(screen.getByRole("heading", { name: "Smileys" })).toBeTruthy();
    },
  },
  Menu: {
    element: <Menu trigger={<button type="button">Actions</button>} items={menuItems} />,
    interact: async (user) => {
      await user.click(screen.getByRole("button", { name: "Actions" }));
      expect(screen.getByRole("menu")).toBeTruthy();
    },
  },
  MessageAttachment: {
    element: (
      <>
        <MessageAttachment
          name="report.pdf"
          url="/files/1"
          size={84_000}
          mediaType="application/pdf"
          kind="file"
        />
        <MessageAttachment
          name="cat.jpg"
          url="/files/4"
          size={2_000_000}
          kind="image"
          thumbnailUrl="/files/4/thumbnail"
          width={400}
          height={300}
          onOpen={() => undefined}
        />
        <MessageAttachment
          name="clip.mp4"
          url="/files/2"
          size={5_000_000}
          kind="video"
          displayUrl="/files/2/display"
        />
        <MessageAttachment name="song.mp3" url="/files/3" size={3_000_000} kind="audio" />
      </>
    ),
  },
  MessageBubble: {
    element: (
      <MessageBubble
        side="other"
        sender={{ name: "Ada Lovelace", avatar: <Avatar name="Ada Lovelace" src="/avatar.png" /> }}
        time="14:02"
        dateTime="2026-10-20T14:02:00Z"
        edited="edited"
        actions={<IconButton label="Message actions" icon={<Icon name="more-horizontal" />} />}
      >
        On my way
      </MessageBubble>
    ),
  },
  PageHeader: {
    element: (
      <PageHeader
        title="Users"
        description="Everyone"
        eyebrow="Admin"
        meta="3"
        actions={<Button>New</Button>}
      />
    ),
  },
  PasswordInput: {
    element: <PasswordInput label="Password" />,
    interact: async (user) => {
      await user.click(screen.getByRole("button", { name: "Show password" }));
    },
  },
  MarkdownEditor: {
    // Content links are relative: an off-origin href would fail the check, as it would anywhere.
    element: (
      <MarkdownEditor
        label="Text"
        hint="Formatted text"
        placeholder="Write here"
        value={"## Plan\n\nBuy **milk** and *bread*\n\n- one\n\n1. two\n\n> soon\n\n[Home](/home)"}
        onChange={() => undefined}
      />
    ),
    interact: async (user) => {
      await user.type(screen.getByRole("textbox", { name: "Text" }), " more");
      await user.click(screen.getByRole("button", { name: "Bold" }));
      await user.click(screen.getByRole("button", { name: "Link" }));
      expect(screen.getByRole("dialog", { name: "Link" })).toBeTruthy();
    },
  },
  MarkdownView: {
    element: (
      <MarkdownView
        value={
          "## Plan\n\nBuy **milk**\n\n- one\n\n> soon\n\n[Home](/home) <script>alert(1)</script>"
        }
      />
    ),
  },
  QrCodePanel: {
    element: (
      <QrCodePanel
        qrCode="data:image/svg+xml;base64,PHN2Zy8+"
        alt="QR code"
        setupKey="JBSWY3DPEHPK3PXP"
        description="Scan it"
      />
    ),
  },
  Radio: { element: <Radio label="One" description="The first" /> },
  RadioGroup: {
    element: (
      <RadioGroup
        label="Plan"
        options={[
          { value: "a", label: "A", description: "First" },
          { value: "b", label: "B" },
        ]}
        defaultValue="a"
      />
    ),
  },
  SegmentedControl: {
    element: (
      <SegmentedControl
        aria-label="View"
        options={["List", { value: "grid", label: "Grid", icon: <Icon name="files" size={14} /> }]}
      />
    ),
  },
  Select: {
    element: (
      <Select
        label="Role"
        placeholder="Pick one"
        options={["Admin", { value: "user", label: "User" }]}
        hint="Their access"
      />
    ),
  },
  SelectMenu: {
    element: (
      <SelectMenu
        label="Resource"
        hint="Whose files to show"
        value="media"
        onChange={() => undefined}
        options={[
          { value: "media", label: "Media", description: "Local folder · /srv/media" },
          { value: "nas", label: "NAS" },
        ]}
      />
    ),
    interact: async (user) => {
      await user.click(screen.getByRole("combobox", { name: "Resource" }));
      expect(screen.getByRole("listbox")).toBeTruthy();
    },
  },
  Sidebar: {
    element: <Sidebar header={<Logo />} sections={sections} activeId="files" footer="Footer" />,
  },
  Switch: { element: <Switch label="Notifications" description="By email" /> },
  Textarea: { element: <Textarea label="Notes" hint="Optional" /> },
  Tooltip: {
    element: (
      <Tooltip content="Export CSV">
        <button type="button">Export</button>
      </Tooltip>
    ),
    interact: async (user) => {
      await user.tab();
      expect(screen.getByRole("tooltip").textContent).toBe("Export CSV");
    },
  },
  Topbar: { element: <Topbar left="Left" center="Center" right="Right" /> },
  Alert: {
    element: (
      <Alert
        tone="danger"
        title="Sign-in failed"
        action={<Button>Try again</Button>}
        onClose={() => undefined}
      >
        The email or password is wrong.
      </Alert>
    ),
  },
  DataTable: {
    element: (
      <DataTable
        caption="Sessions"
        columns={[
          { key: "device", header: "Device" },
          { key: "requests", header: "Requests", align: "right", width: 120, mono: true },
          { key: "status", header: "Status", render: () => <Badge tone="success">Active</Badge> },
        ]}
        rows={[{ id: "ses_1", device: "Firefox", requests: 1284 }]}
      />
    ),
  },
  DescriptionList: {
    element: (
      <>
        <DescriptionList
          labelWidth={96}
          items={[
            { label: "Event ID", value: "evt_1", mono: true, copyable: true },
            { label: "IP address" },
          ]}
        />
        <DescriptionList
          layout="stacked"
          columns={2}
          items={[{ label: "Actor", value: "System" }]}
        />
      </>
    ),
  },
  Dialog: {
    element: (
      <Dialog
        title="Sign out this session?"
        description="The device has to sign in again."
        tone="danger"
        width={520}
        onClose={() => undefined}
        actions={<Button variant="danger">Sign out session</Button>}
      >
        Body
      </Dialog>
    ),
  },
  ImageViewer: {
    element: (
      <ImageViewer
        open
        name="cat.jpg"
        src="/files/4/display"
        originalUrl="/files/4"
        onClose={() => undefined}
      />
    ),
  },
  Drawer: {
    element: (
      <Drawer
        title="Session signed out"
        description="14:02 UTC"
        width={560}
        onClose={() => undefined}
        footer={<Button variant="secondary">Copy JSON</Button>}
      >
        Fields
      </Drawer>
    ),
  },
  EmptyState: {
    element: (
      <EmptyState
        icon="folder-open"
        title="No files yet"
        description="Upload files to start."
        action={<Button>Upload files</Button>}
      />
    ),
  },
  Pagination: { element: <Pagination summary="Showing 50 events" hasNext /> },
  Tabs: {
    element: (
      <>
        <Tabs
          id="t"
          aria-label="Sections"
          tabs={["General", { value: "security", label: "Security", count: 2 }]}
          value="General"
        />
        <Tabs
          aria-label="Account"
          value="profile"
          tabs={[{ value: "profile", label: "Profile", href: "/settings/profile" }]}
        />
      </>
    ),
  },
  TabPanel: {
    element: (
      <TabPanel tabsId="t" value="General">
        Panel
      </TabPanel>
    ),
  },
  Tag: {
    element: (
      <>
        <Tag selected onClick={() => undefined} count={3}>
          Failed
        </Tag>
        <Tag onRemove={() => undefined} icon={<Icon name="files" size={14} />}>
          Files
        </Tag>
      </>
    ),
  },
  Timeline: {
    element: (
      <Timeline
        groups={[
          {
            heading: "Today",
            description: "1 event",
            items: [
              {
                actor: "Ada",
                title: "signed in",
                time: "14:02",
                dateTime: "2026-10-20T14:02:00Z",
                tone: "success",
                meta: <Badge>Web</Badge>,
                action: <Button>Details</Button>,
              },
            ],
          },
        ]}
      />
    ),
  },
  Toast: {
    element: (
      <Toast
        tone="success"
        title="Link revoked"
        description="Nobody can open it now."
        onClose={() => undefined}
      />
    ),
  },
  ToastProvider: {
    element: (
      <ToastProvider>
        <ShowToast />
      </ToastProvider>
    ),
    interact: async (user) => {
      await user.click(screen.getByRole("button", { name: "Show toast" }));
      expect(screen.getByText("Session signed out")).toBeTruthy();
    },
  },
  AppShell: {
    element: (
      <>
        <AppShell
          variant="admin"
          sections={sections}
          activeId="files"
          breadcrumbs={<Breadcrumbs items={[{ label: "Files" }]} />}
          account={account}
        >
          <PageHeader title="Files" />
        </AppShell>
        <AppShell
          variant="user"
          sections={sections}
          account={{ name: "Grace Hopper", items: [{ label: "Profile" }] }}
        />
      </>
    ),
    interact: async (user) => {
      await user.click(screen.getByRole("button", { name: "Account: Ada Lovelace" }));
      expect(screen.getByRole("menu")).toBeTruthy();
    },
  },
  AuthLayout: {
    element: (
      <AuthLayout title="Sign in" description="Welcome back" footer="Footer">
        Form
      </AuthLayout>
    ),
  },
  ProgressBar: { element: <ProgressBar label="Upload of report.pdf" value={40} /> },
  DropZone: {
    element: <DropZone onFiles={() => undefined} description="Into Photos" />,
    interact: async () => {
      fireEvent.dragEnter(window, { dataTransfer: { types: ["Files"], files: [] } });
      expect(await screen.findByRole("region", { name: "Drop files to upload" })).toBeTruthy();
    },
  },
  UploadQueue: {
    element: (
      <UploadQueue
        items={[
          { id: "1", name: "report.pdf", bytesSent: 10, bytesTotal: 40, state: "uploading" },
          {
            id: "2",
            name: "photo.jpg",
            bytesSent: 0,
            bytesTotal: 40,
            state: "failed",
            error: "Not enough space",
          },
        ]}
        onPause={() => undefined}
        onResume={() => undefined}
        onCancel={() => undefined}
        onRetry={() => undefined}
        onClose={() => undefined}
      />
    ),
  },
};

function isComponent(name: string, value: unknown): boolean {
  if (!/^[A-Z]/.test(name)) return false;
  // forwardRef/memo components are objects tagged with $$typeof.
  return (
    typeof value === "function" ||
    (typeof value === "object" && value !== null && "$$typeof" in value)
  );
}

const exportedComponents = Object.entries(designSystem)
  .filter(([name, value]) => isComponent(name, value))
  .map(([name]) => name);

/**
 * The one exception to custom-property-only styles: FullCalendar (inside CalendarView's
 * `[data-nha-calendar]` root, and in the day popover it appends to <body>) positions and sizes its
 * parts through React `style` props, which the CSP allows (CSSOM, not markup). These are the
 * properties it sets: those seen rendering every view and the "+N more" popover here, and those its
 * source sets once a browser has measured the layout (event and now-line positions, scrollbar
 * gutters), which jsdom never does.
 */
const FULLCALENDAR_STYLE_PROPERTIES: ReadonlySet<string> = new Set([
  "top",
  "bottom",
  "left",
  "right",
  "inset-inline",
  "inset-inline-start",
  "inset-inline-end",
  "width",
  "min-width",
  "height",
  "min-height",
  "z-index",
  "visibility",
  "flex-basis",
  "flex-grow",
  "margin-top",
  "margin-bottom",
  "margin-inline-end",
  "overflow",
  "overflow-x",
  "overflow-y",
  "aspect-ratio",
  "outline",
  "display",
]);

/** FullCalendar's "+N more" popover: a dialog of one day, which it appends to <body>. */
const FULLCALENDAR_POPOVER = "[role=dialog][data-date][id*='_popover-']";

/** Whether an inline style declaration is one FullCalendar sets inside CalendarView. */
function isFullCalendarStyle(element: Element, declaration: string): boolean {
  const property = declaration.split(":")[0]?.trim() ?? "";
  const inCalendar = element.closest(`[data-nha-calendar], ${FULLCALENDAR_POPOVER}`) !== null;
  return inCalendar && FULLCALENDAR_STYLE_PROPERTIES.has(property);
}

/** A `src`/`href` that would load or lead to another origin. */
const OFF_ORIGIN = /^(?:https?:|\/\/)/i;
const URL_ATTRIBUTES = ["src", "href", "srcset", "action", "formaction"] as const;

function expectCspSafe(headBefore: readonly Element[]): void {
  // test/setup.ts adds a test-only <style> to <head> before any test: only compare with that.
  expect(Array.from(document.head.children)).toEqual(headBefore);
  expect(document.body.querySelectorAll("style, script, link, iframe")).toHaveLength(0);
  const nonCustomStyles = Array.from(document.querySelectorAll("[style]")).flatMap((element) =>
    (element.getAttribute("style") ?? "")
      .split(";")
      .map((declaration) => declaration.trim())
      .filter((declaration) => declaration !== "" && !/^--[\w-]+\s*:/.test(declaration))
      .filter((declaration) => !isFullCalendarStyle(element, declaration))
      .map((declaration) => `${declaration} in ${element.outerHTML}`),
  );
  expect(nonCustomStyles).toEqual([]);
  const offOrigin = Array.from(
    document.querySelectorAll("[src], [href], [srcset], [action], [formaction]"),
  ).flatMap((element) =>
    URL_ATTRIBUTES.map((attribute) => element.getAttribute(attribute)?.trim())
      .filter((value) => value !== undefined && OFF_ORIGIN.test(value))
      .map((value) => `${value} in ${element.outerHTML}`),
  );
  expect(offOrigin).toEqual([]);
}

async function noInteraction(): Promise<void> {
  // Nothing to open.
}

describe("CSP safety of every exported component", () => {
  it("has a case for every exported component, and no case for anything else", () => {
    expect(exportedComponents.toSorted()).toEqual(Object.keys(cases).toSorted());
  });

  it.each(exportedComponents)(
    "%s renders no style/script/link/iframe, only custom-property styles, nothing off-origin",
    async (name) => {
      const testCase = cases[name];
      if (testCase === undefined)
        throw new Error(`Add a case for ${name} to test/csp-safe.test.tsx.`);
      const headBefore = Array.from(document.head.children);
      const user = userEvent.setup();
      render(testCase.element);
      expectCspSafe(headBefore);
      await (testCase.interact ?? noInteraction)(user);
      expectCspSafe(headBefore);
    },
  );
});
