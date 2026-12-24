/**
 * Every component and layout the package exports renders under the production CSP
 * (`style-src 'self'`, no inline script, nothing loaded from another origin): no `<style>`,
 * `<script>`, `<link>` or `<iframe>` is put on the page, no `style` attribute is written as markup,
 * a style written through the CSSOM only sets custom properties (`--*`, read by the compiled
 * classes) or what a named library exemption covers (FullCalendar, Radix, Motion, Vaul), and no
 * `src`/`href` leaves the origin.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { userEvent, type UserEvent } from "@testing-library/user-event";
import { visualElementStore } from "motion/react";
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
  ErrorState,
  Field,
  FieldGroup,
  FieldRow,
  FolderPathInput,
  FormActions,
  FormDialog,
  Icon,
  IconButton,
  IconButtonLink,
  ImageViewer,
  Input,
  ItemLink,
  LoadingState,
  Logo,
  MarkdownEditor,
  MarkdownView,
  MentionInput,
  MentionText,
  MentionTextarea,
  Menu,
  MessageAttachment,
  ChatMessage,
  MessageQuote,
  PageHeader,
  PageLayout,
  PageNoticeProvider,
  Pagination,
  PasswordInput,
  Poll,
  ProgressBar,
  QrCodePanel,
  Radio,
  ReactionChips,
  ReactionPicker,
  RadioGroup,
  Section,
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
  outside: "Outside calendar",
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
    // In a form, so Radix renders its hidden native input (the bubble input) too.
    element: (
      <form>
        <Checkbox label="Remember me" description="On this device" indeterminate />
      </form>
    ),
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
  ItemLink: {
    element: (
      <>
        <ItemLink state="available" title="Pasta night" moduleName="Notes" href="/notes/1" />
        <ItemLink state="switched-off" moduleName="Notes" />
        <ItemLink state="not-available" moduleName="Notes" />
      </>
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
      // The tooltip shows once the pointer has rested on the chip.
      expect(await screen.findByRole("tooltip")).toBeTruthy();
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
  ChatMessage: {
    element: (
      <ChatMessage
        sender={{ name: "Ada Lovelace", avatar: <Avatar name="Ada Lovelace" src="/avatar.png" /> }}
        time="14:02"
        dateTime="2026-10-20T14:02:00Z"
        edited="edited"
        actions={<IconButton label="Message actions" icon={<Icon name="more-horizontal" />} />}
      >
        On my way
      </ChatMessage>
    ),
  },
  PageHeader: {
    element: (
      <PageHeader
        title="Users"
        description="Everyone"
        back={<IconButtonLink href="/" label="Admin" icon={<Icon name="arrow-left" />} />}
        meta="3"
        actions={<Button>New</Button>}
      />
    ),
  },
  PageNoticeProvider: {
    element: (
      <PageNoticeProvider notice={<Alert tone="warning">Add a second step</Alert>}>
        <PageHeader title="Users" />
      </PageNoticeProvider>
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
    // In a form, so Radix renders its hidden native inputs (the bubble inputs) too.
    element: (
      <form>
        <RadioGroup
          label="Plan"
          options={[
            { value: "a", label: "A", description: "First" },
            { value: "b", label: "B" },
          ]}
          defaultValue="a"
        />
      </form>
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
  Switch: {
    // In a form, so Radix renders its hidden native input (the bubble input) too.
    element: (
      <form>
        <Switch label="Notifications" description="By email" />
      </form>
    ),
  },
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
  ErrorState: {
    element: (
      <ErrorState
        title="The files didn't load."
        description="Check the connection."
        onRetry={() => undefined}
        retryLabel="Try again"
      />
    ),
  },
  FieldGroup: {
    element: (
      <FieldGroup legend="When">
        <Input label="Starts" />
      </FieldGroup>
    ),
  },
  FieldRow: {
    element: (
      <FieldRow>
        <Input label="Date" />
        <Input label="Time" />
      </FieldRow>
    ),
  },
  FolderPathInput: {
    element: (
      <FolderPathInput
        label="Folder"
        value="/ho"
        onChange={() => undefined}
        fetchSuggestions={() => Promise.resolve({ folders: ["homes", "hosts"], truncated: true })}
        debounceMs={0}
      />
    ),
    interact: async (user) => {
      await user.click(screen.getByRole("combobox", { name: "Folder" }));
      expect(await screen.findAllByRole("option")).toHaveLength(2);
    },
  },
  FormActions: {
    element: (
      <FormActions
        error={<Alert tone="danger">The folder wasn't saved.</Alert>}
        destructive={<Button variant="danger">Delete</Button>}
        cancel={<Button variant="secondary">Cancel</Button>}
        primary={<Button type="submit">Save changes</Button>}
      />
    ),
  },
  FormDialog: {
    element: (
      <FormDialog
        open
        onOpenChange={() => undefined}
        title="New folder"
        description="Folders are your own."
        primary={{ label: "Make the folder" }}
        cancelLabel="Cancel"
        closeLabel="Close"
        onSubmit={() => undefined}
      >
        <Input label="Name" />
      </FormDialog>
    ),
  },
  LoadingState: {
    element: <LoadingState label="Loading files" rows={2} slowMessage="This is taking longer." />,
  },
  PageLayout: {
    element: (
      <PageLayout
        width="narrow"
        header={<PageHeader title="Files" actions={<Button>Upload</Button>} />}
      >
        <Card>Content</Card>
      </PageLayout>
    ),
  },
  Section: {
    element: (
      <Section
        title="Members"
        description="Everyone in the family."
        actions={<Button>Invite</Button>}
      >
        Rows
      </Section>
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
  Poll: {
    element: (
      <Poll
        question="Pizza or sushi?"
        status="Poll · one choice"
        options={[
          {
            id: "1",
            label: "Pizza",
            accessibleLabel: "Pizza, 1 vote: Ada",
            voters: [{ id: "1", name: "Ada", color: "teal" }],
            chosen: true,
          },
          { id: "2", label: "Sushi", accessibleLabel: "Sushi, 0 votes", voters: [], chosen: false },
        ]}
        voterCount={1}
        onToggle={() => undefined}
        voted="1 voted"
        onShowVoters={() => undefined}
        showVotersLabel="Who voted: 1 voted"
      />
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

/*
 * How a style gets onto an element decides whether the CSP (`style-src 'self'`, no
 * 'unsafe-inline') lets it through. A `style` attribute written as markup (parsed HTML, or
 * `setAttribute("style", …)`) is refused, whatever it holds. A CSSOM write (`element.style.x = …`,
 * `style.setProperty`, `style.cssText`, and React's `style` prop, which React DOM applies through
 * the CSSOM) is allowed. jsdom shows both as the same `style` attribute, so the test watches the
 * markup ways of writing one below: each is a failure. What is left on the page was written through
 * the CSSOM, and may set only custom properties (`--*`, read by the compiled classes) or what a
 * named library exemption below covers.
 */

/** Every `style` attribute written as markup since the test began, as the element it ended on. */
const markupStyleWrites: string[] = [];

function noteMarkupStyle(element: Element | null, how: string): void {
  if (element !== null) markupStyleWrites.push(`${how}: ${element.outerHTML}`);
}

/** The elements with a `style` attribute under `root`, itself included. */
function styledElements(root: Node | null): Element[] {
  if (root === null) return [];
  const own = root instanceof Element && root.hasAttribute("style") ? [root] : [];
  const descendants =
    root instanceof Element || root instanceof Document || root instanceof DocumentFragment
      ? Array.from(root.querySelectorAll("[style]"))
      : [];
  return [...own, ...descendants];
}

/** Runs `parse` and notes each element it left with a `style` attribute under `root` that wasn't there before. */
function noteParsedStyles<T>(root: Node | null, how: string, parse: () => T): T {
  const before = new Set(styledElements(root));
  const result = parse();
  for (const element of styledElements(root)) {
    if (!before.has(element)) noteMarkupStyle(element, how);
  }
  return result;
}

function isStyleName(name: string): boolean {
  return name.toLowerCase() === "style";
}

/** What a watched call does around the original: `call` runs it and answers its result. */
type Around = (call: () => unknown, receiver: unknown, args: readonly unknown[]) => unknown;

/** Replaces a prototype's method with one that runs `around` the original. */
function watchMethod(prototype: object, name: string, around: Around): void {
  const original: unknown = Object.getOwnPropertyDescriptor(prototype, name)?.value;
  if (typeof original !== "function") throw new Error(`No method ${name} to watch.`);
  Object.defineProperty(prototype, name, {
    configurable: true,
    writable: true,
    value: function watched(this: unknown, ...args: unknown[]): unknown {
      return around(() => Reflect.apply(original, this, args), this, args);
    },
  });
}

/** Replaces a prototype's setter with one that runs `around` the original. */
function watchSetter(prototype: object, name: string, around: Around): void {
  const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
  const set: unknown = descriptor === undefined ? undefined : Reflect.get(descriptor, "set");
  if (descriptor === undefined || typeof set !== "function") {
    throw new Error(`No setter ${name} to watch.`);
  }
  Object.defineProperty(prototype, name, {
    ...descriptor,
    set: function watched(this: unknown, value: unknown): void {
      around(() => Reflect.apply(set, this, [value]), this, [value]);
    },
  });
}

/** The attribute name a watched call names, if it is a string. */
function nameArgument(args: readonly unknown[], index: number): string {
  const name = args[index];
  return typeof name === "string" ? name : "";
}

// Attribute writes: the CSP refuses `setAttribute("style", …)` and its kin.
watchMethod(Element.prototype, "setAttribute", (call, receiver, args) => {
  const result = call();
  if (receiver instanceof Element && isStyleName(nameArgument(args, 0))) {
    noteMarkupStyle(receiver, "setAttribute");
  }
  return result;
});
watchMethod(Element.prototype, "setAttributeNS", (call, receiver, args) => {
  const result = call();
  const namespace = args[0];
  if (
    receiver instanceof Element &&
    (namespace === null || namespace === undefined || namespace === "") &&
    isStyleName(nameArgument(args, 1))
  ) {
    noteMarkupStyle(receiver, "setAttributeNS");
  }
  return result;
});
for (const [prototype, name] of [
  [Element.prototype, "setAttributeNode"],
  [Element.prototype, "setAttributeNodeNS"],
  [NamedNodeMap.prototype, "setNamedItem"],
  [NamedNodeMap.prototype, "setNamedItemNS"],
] as const) {
  watchMethod(prototype, name, (call, _receiver, args) => {
    const result = call();
    const attribute = args[0];
    if (attribute instanceof Attr && isStyleName(attribute.name)) {
      noteMarkupStyle(attribute.ownerElement, name);
    }
    return result;
  });
}
for (const [prototype, name] of [
  [Attr.prototype, "value"],
  [Node.prototype, "nodeValue"],
  [Node.prototype, "textContent"],
] as const) {
  watchSetter(prototype, name, (call, receiver) => {
    call();
    if (receiver instanceof Attr && isStyleName(receiver.name)) {
      noteMarkupStyle(receiver.ownerElement, `Attr.${name}`);
    }
    return undefined;
  });
}
// Parsed HTML: the CSP refuses a `style` attribute in markup it parses.
watchSetter(Element.prototype, "innerHTML", (call, receiver) =>
  noteParsedStyles(receiver instanceof Element ? receiver : null, "innerHTML", call),
);
watchSetter(Element.prototype, "outerHTML", (call, receiver) =>
  noteParsedStyles(receiver instanceof Element ? receiver.parentNode : null, "outerHTML", call),
);
watchMethod(Element.prototype, "insertAdjacentHTML", (call, receiver) =>
  noteParsedStyles(
    receiver instanceof Element ? (receiver.parentNode ?? receiver) : null,
    "insertAdjacentHTML",
    call,
  ),
);
for (const [prototype, name] of [
  [Range.prototype, "createContextualFragment"],
  [DOMParser.prototype, "parseFromString"],
] as const) {
  watchMethod(prototype, name, (call) => {
    const parsed = call();
    for (const element of styledElements(parsed instanceof Node ? parsed : null)) {
      noteMarkupStyle(element, name);
    }
    return parsed;
  });
}
for (const name of ["write", "writeln"] as const) {
  watchMethod(Document.prototype, name, (call, receiver) =>
    noteParsedStyles(receiver instanceof Document ? receiver : null, `document.${name}`, call),
  );
}

/**
 * A library's CSSOM style writes, which the CSP allows: named after the library, and as narrow as
 * what it writes (the elements and properties, sometimes the values). It never covers a markup
 * `style` attribute, which fails above whatever wrote it.
 */
interface StyleExemption {
  readonly name: string;
  readonly covers: (element: Element, property: string, value: string) => boolean;
}

/** Whether `property` is one of `names`, or a longhand of one (`transition` → `transition-duration`). */
function isPropertyOf(property: string, names: readonly string[]): boolean {
  return names.some((name) => property === name || property.startsWith(`${name}-`));
}

/**
 * FullCalendar (inside CalendarView's `[data-nha-calendar]` root, and in the day popover it
 * appends to <body>) positions and sizes its parts through its `style` props. These are the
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

/** The Radix Popper wrapper every Radix popover, menu and tooltip content is placed in. */
const RADIX_POPPER_WRAPPER = "[data-radix-popper-content-wrapper]";

const STYLE_EXEMPTIONS: readonly StyleExemption[] = [
  {
    name: "FullCalendar",
    covers: (element, property) =>
      element.closest(`[data-nha-calendar], ${FULLCALENDAR_POPOVER}`) !== null &&
      FULLCALENDAR_STYLE_PROPERTIES.has(property),
  },
  {
    // Floating UI places the wrapper (fixed position and transform, off the page until measured)
    // and hides it when its anchor is hidden.
    name: "Radix Popper",
    covers: (element, property) =>
      element.matches(RADIX_POPPER_WRAPPER) &&
      isPropertyOf(property, [
        "position",
        "left",
        "top",
        "transform",
        "min-width",
        "z-index",
        "visibility",
        "pointer-events",
        "will-change",
      ]),
  },
  {
    // Popper keeps the content's own animation off (`animation: none`) until it is placed.
    name: "Radix Popper content",
    covers: (element, property) =>
      element.parentElement?.matches(RADIX_POPPER_WRAPPER) === true &&
      isPropertyOf(property, ["animation"]),
  },
  {
    // FocusGuards: the invisible focusable spans at the ends of <body> that trap focus in a layer.
    name: "Radix focus guards",
    covers: (element, property) =>
      element.matches("span[data-radix-focus-guard]") &&
      isPropertyOf(property, ["outline", "opacity", "position", "pointer-events"]),
  },
  {
    // DismissableLayer: `pointer-events: none` on <body> while a modal layer is open, and
    // `pointer-events: auto` (or none) on its layers and overlays, which Radix marks with data-state.
    name: "Radix dismissable layer",
    covers: (element, property, value) =>
      property === "pointer-events" &&
      (element === document.body
        ? value === "none"
        : element.hasAttribute("data-state") && (value === "auto" || value === "none")),
  },
  {
    // RovingFocusGroup: `outline: none` on the focusable group (tab list, radio group, toggle
    // group, menu; Radio's lone group is role none), which hands focus to its items at once.
    name: "Radix roving focus group",
    covers: (element, property) =>
      property === "outline" &&
      element.hasAttribute("tabindex") &&
      ["radiogroup", "tablist", "menu", "none"].includes(element.getAttribute("role") ?? ""),
  },
  {
    // Collapsible: turns its content's transition and animation off for a moment, to measure it.
    name: "Radix collapsible",
    covers: (element, property) =>
      element.matches("[data-state][id^='radix-']") &&
      isPropertyOf(property, ["transition-duration", "animation-name"]),
  },
  {
    // The hidden native input Checkbox, Radio and Switch render in a form (the bubble input),
    // laid over the button, invisible and click-through, so the form sees its value.
    name: "Radix bubble input",
    covers: (element, property) =>
      element.matches("input[aria-hidden='true'][tabindex='-1']") &&
      element.previousElementSibling?.matches(
        "button[role=checkbox], button[role=radio], button[role=switch]",
      ) === true &&
      isPropertyOf(property, [
        "position",
        "pointer-events",
        "opacity",
        "margin",
        "transform",
        "width",
        "height",
      ]),
  },
  {
    // Motion animates opacity and transforms through the CSSOM, only on the elements it renders
    // (its visual elements).
    name: "Motion",
    covers: (element, property) =>
      visualElementStore.has(element) && isPropertyOf(property, ["opacity", "transform"]),
  },
  {
    // Vaul moves the drawer while it opens and is dragged, and sizes it above a phone's keyboard;
    // it also shifts a focused field inside (for iOS Safari) out of the way.
    name: "Vaul drawer",
    covers: (element, property) =>
      element.closest("[data-vaul-drawer]") !== null &&
      (element.matches("[data-vaul-drawer]")
        ? isPropertyOf(property, ["transform", "transition", "height", "bottom"])
        : property === "transform"),
  },
  {
    // Vaul fades the overlay with the drag.
    name: "Vaul overlay",
    covers: (element, property) =>
      element.matches("[data-vaul-overlay]") && isPropertyOf(property, ["opacity", "transition"]),
  },
  {
    // Vaul turns smooth scrolling off while open, pads <html> for the scrollbar, pins <body> in
    // place on iOS Safari and gives <body> its pointer events back as it closes.
    name: "Vaul page",
    covers: (element, property) =>
      (element === document.documentElement &&
        (property === "scroll-behavior" || property === "padding-right")) ||
      (element === document.body &&
        ["position", "top", "left", "right", "height", "pointer-events"].includes(property)),
  },
];

/** The exemption that covers a CSSOM style declaration, if one does. */
function exemptionFor(element: Element, declaration: string): StyleExemption | undefined {
  const [property = "", ...rest] = declaration.split(":");
  const name = property.trim();
  const value = rest.join(":").trim();
  return STYLE_EXEMPTIONS.find((exemption) => exemption.covers(element, name, value));
}

/** A `src`/`href` that would load or lead to another origin. */
const OFF_ORIGIN = /^(?:https?:|\/\/)/i;
const URL_ATTRIBUTES = ["src", "href", "srcset", "action", "formaction"] as const;

function expectCspSafe(headBefore: readonly Element[]): void {
  // test/setup.ts adds a test-only <style> to <head> before any test: only compare with that.
  expect(Array.from(document.head.children)).toEqual(headBefore);
  expect(document.body.querySelectorAll("style, script, link, iframe")).toHaveLength(0);
  // A style attribute written as markup fails, custom properties and libraries alike.
  expect(markupStyleWrites).toEqual([]);
  // What is left was written through the CSSOM.
  const nonCustomStyles = Array.from(document.querySelectorAll("[style]")).flatMap((element) =>
    (element.getAttribute("style") ?? "")
      .split(";")
      .map((declaration) => declaration.trim())
      .filter((declaration) => declaration !== "" && !/^--[\w-]+\s*:/.test(declaration))
      .filter((declaration) => exemptionFor(element, declaration) === undefined)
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

  it("tells a style attribute written as markup from a CSSOM write", () => {
    markupStyleWrites.length = 0;
    const host = document.createElement("div");
    host.style.opacity = "0";
    host.style.setProperty("--x", "1");
    host.style.cssText += "transform: none;";
    expect(markupStyleWrites).toEqual([]);

    host.setAttribute("style", "--x: 1");
    host.innerHTML = `<span style="color: red"></span><span></span>`;
    host.insertAdjacentHTML("beforeend", `<b style="color: red"></b>`);
    const attribute = document.createAttribute("style");
    attribute.value = "color: red";
    host.querySelectorAll("span")[1]?.setAttributeNode(attribute);
    expect(markupStyleWrites.map((write) => write.split(":")[0])).toEqual([
      "setAttribute",
      "innerHTML",
      "insertAdjacentHTML",
      "setAttributeNode",
    ]);
    markupStyleWrites.length = 0;
  });

  it.each(exportedComponents)(
    "%s renders no style/script/link/iframe, only custom-property styles, nothing off-origin",
    async (name) => {
      const testCase = cases[name];
      if (testCase === undefined)
        throw new Error(`Add a case for ${name} to test/csp-safe.test.tsx.`);
      const headBefore = Array.from(document.head.children);
      markupStyleWrites.length = 0;
      const user = userEvent.setup();
      render(testCase.element);
      expectCspSafe(headBefore);
      await (testCase.interact ?? noInteraction)(user);
      expectCspSafe(headBefore);
    },
  );
});
