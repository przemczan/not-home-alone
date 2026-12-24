/**
 * Every control and tappable row is at least 44 × 44px (decision 0006, spec › Sizes). jsdom does no
 * layout, so this checks by class: each tappable element of every exported component carries a
 * 44px-or-taller control or row size, or `hit-area` (a centred 44px `::after`) on a positioned
 * element. A checkbox, radio or switch passes through its label row. A new small control, or a new
 * component without a case here, fails.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { userEvent, type UserEvent } from "@testing-library/user-event";
import { useState } from "react";
import type * as React from "react";
import { describe, expect, it } from "vitest";
import * as brand from "../src/brand/index.ts";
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
  type CalendarViewEvent,
  type CalendarViewLabels,
  type MentionValue,
  type MenuItem,
  type SidebarSection,
} from "../src/index.ts";

/** Classes that make an element at least 44px tall (and, for `size-*`, wide). */
const TOUCH_SIZE_CLASSES = [
  "h-control-md",
  "min-h-control-md",
  "size-control-md",
  "h-control-lg",
  "min-h-control-lg",
  "size-control-lg",
  "h-row",
  "min-h-row",
  "h-row-relaxed",
  "min-h-row-relaxed",
] as const;

/** `hit-area`'s `::after` is absolutely positioned: it centres on the element only if this is positioned. */
const POSITIONING_CLASSES = ["relative", "absolute", "fixed", "sticky"] as const;

/**
 * What a user can tap: native controls, links (CalendarView's day links are FullCalendar's
 * `role="link"`), and the ARIA roles of options, items and tabs.
 */
const TAPPABLE = [
  "button",
  "a[href]",
  "[role='link']",
  "summary",
  "input:not([type='hidden'])",
  "textarea",
  "select",
  "[role='option']",
  "[role='menuitem']",
  "[role='tab']",
  "[role='radio']",
  "[role='checkbox']",
  "[role='switch']",
].join(", ");

function hasOwnTouchTarget(element: Element): boolean {
  const { classList } = element;
  if (TOUCH_SIZE_CLASSES.some((name) => classList.contains(name))) return true;
  return (
    classList.contains("hit-area") && POSITIONING_CLASSES.some((name) => classList.contains(name))
  );
}

/**
 * Whether the element is a 44px touch target, by its classes. A checkbox, radio or switch input
 * keeps its small visual size: its label row is the target. A text input's box (Input's wrapper
 * around the `<input>`) may carry the height for it.
 */
function hasTouchTarget(element: Element): boolean {
  if (hasOwnTouchTarget(element)) return true;
  // A link in formatted text (MarkdownEditor, MarkdownView) is a word in a sentence, not a control:
  // WCAG 2.5.8 exempts inline targets whose size the line of text sets (decision 0006).
  if (element.matches("[data-nha-prose] a[href]")) return true;
  if (element instanceof HTMLInputElement) {
    if (element.type === "checkbox" || element.type === "radio") {
      const row = element.closest("label");
      return row !== null && hasOwnTouchTarget(row);
    }
    return element.parentElement !== null && hasOwnTouchTarget(element.parentElement);
  }
  return false;
}

function describeElement(element: Element): string {
  const name = element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 30) ?? "";
  const role = element.getAttribute("role");
  return `<${element.tagName.toLowerCase()}${role === null ? "" : ` role="${role}"`}> "${name}" class="${element.getAttribute("class") ?? ""}"`;
}

interface Case {
  readonly element: React.ReactElement;
  /** Opens what the component shows only on interaction (a menu, a list, a toast). */
  readonly interact?: (user: UserEvent) => Promise<void>;
  /** How many tappable elements it has at least, so a case can't pass by rendering none. */
  readonly targets: number;
}

const menuItems: MenuItem[] = [
  { heading: "Row" },
  { label: "Edit", icon: <Icon name="files" size={14} />, shortcut: "E" },
  { divider: true },
  { label: "Delete", danger: true },
  { label: "Archive", disabled: true },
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
    <Button
      onClick={() =>
        toast.show({
          tone: "success",
          title: "Session signed out",
          action: <Button>Undo</Button>,
          duration: 0,
        })
      }
    >
      Show toast
    </Button>
  );
}

/** One case per exported component (brand marks aside): a new export fails until it is added here. */
const cases: Readonly<Record<string, Case>> = {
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
    targets: 2,
  },
  AppShell: {
    element: (
      <>
        <AppShell
          variant="admin"
          sections={sections}
          activeId="files"
          breadcrumbs={<Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Files" }]} />}
          account={account}
        >
          <PageHeader title="Files" />
        </AppShell>
        <AppShell
          variant="admin"
          collapsed
          sections={sections}
          account={{ name: "Alan Turing", items: [{ label: "Sign out" }] }}
        />
        <AppShell
          variant="user"
          sections={sections}
          account={{ name: "Grace Hopper", items: [{ label: "Profile" }] }}
        />
      </>
    ),
    interact: async (user) => {
      await user.click(screen.getByRole("button", { name: "Account: Ada Lovelace" }));
      expect(screen.getAllByRole("menuitem").length).toBeGreaterThan(0);
    },
    // admin: 2 sidebar items, toggle, breadcrumb, theme, account, menu item; collapsed: 2 + 3;
    // user: 2 nav items, theme, account. A closed Radix menu renders no items.
    targets: 16,
  },
  AuthLayout: {
    element: (
      <AuthLayout title="Sign in" description="Welcome back" footer="Footer">
        <Input label="Email" />
      </AuthLayout>
    ),
    targets: 1,
  },
  Avatar: { element: <Avatar name="Ada Lovelace" />, targets: 0 },
  AvatarStack: {
    element: <AvatarStack label="Seen by Ada" members={[{ id: "1", name: "Ada" }]} />,
    targets: 0,
  },
  Badge: { element: <Badge dot>Active</Badge>, targets: 0 },
  Breadcrumbs: {
    element: (
      <Breadcrumbs
        items={[
          { label: "Admin", href: "/admin" },
          { label: "Users", onClick: () => undefined },
          { label: "Ada" },
        ]}
      />
    ),
    targets: 2,
  },
  Button: {
    element: (
      <>
        <Button>Save</Button>
        <Button size="lg" variant="secondary">
          Export
        </Button>
      </>
    ),
    targets: 2,
  },
  ButtonLink: {
    element: (
      <>
        <ButtonLink href="/next">Continue</ButtonLink>
        <ButtonLink href="/download" size="lg" variant="secondary">
          Download
        </ButtonLink>
      </>
    ),
    targets: 2,
  },
  CalendarView: {
    element: (
      <>
        <CalendarView
          view="month"
          compact
          pickedDate="2026-12-16"
          date="2026-12-14"
          now="2026-12-14T10:30"
          locale="en"
          labels={calendarLabels}
          events={calendarEvents}
          onRangeChange={() => undefined}
          onEventOpen={() => undefined}
          onDayPick={() => undefined}
        />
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
      </>
    ),
    interact: async (user) => {
      await user.click(screen.getByRole("button", { name: "+2 more" }));
    },
    // Five weeks of day links in each month, and the popover's close button.
    targets: 71,
  },
  Card: {
    element: (
      <Card
        title="Title"
        actions={<IconButton label="More" icon={<Icon name="more-horizontal" />} />}
      >
        Body
      </Card>
    ),
    targets: 1,
  },
  Checkbox: {
    element: (
      <>
        <Checkbox label="Remember me" description="On this device" />
        <Checkbox aria-label="Select all rows" indeterminate />
      </>
    ),
    targets: 2,
  },
  CodeInput: {
    element: <CodeInput label="Authenticator code" value="12" onChange={() => undefined} />,
    targets: 6,
  },
  Combobox: {
    element: (
      <Combobox
        label="Folder"
        value="ho"
        onChange={() => undefined}
        options={[{ value: "homes" }, { value: "hosts" }]}
        onSelect={() => undefined}
      />
    ),
    interact: async (user) => {
      await user.click(screen.getByRole("combobox", { name: "Folder" }));
      await user.keyboard("{ArrowDown}");
      expect(screen.getAllByRole("option")).toHaveLength(2);
    },
    targets: 3,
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
    // The delete button of the comment the viewer may delete.
    targets: 1,
  },
  CopyField: {
    element: <CopyField label="Command" value="npx create-vite@latest my-app" />,
    targets: 1,
  },
  DataTable: {
    element: (
      <DataTable
        caption="Sessions"
        columns={[
          { key: "device", header: "Device", sortable: true },
          { key: "requests", header: "Requests", align: "right", sortable: true },
          {
            key: "actions",
            header: "",
            render: () => <Button variant="secondary">Sign out</Button>,
          },
        ]}
        rows={[{ id: "ses_1", device: "Firefox", requests: 1284 }]}
        sort={{ key: "requests", order: "desc" }}
        onSortChange={() => undefined}
      />
    ),
    targets: 3,
  },
  DescriptionList: {
    element: (
      <DescriptionList
        items={[{ label: "Event ID", value: "evt_1", mono: true, copyable: true }]}
      />
    ),
    targets: 1,
  },
  Dialog: {
    element: (
      <>
        <Dialog
          title="Sign out this session?"
          onClose={() => undefined}
          actions={<Button variant="danger">Sign out session</Button>}
        >
          Body
        </Dialog>
        <Dialog inline title="Inline" onClose={() => undefined}>
          Body
        </Dialog>
      </>
    ),
    targets: 3,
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
    // The close button and the Download original link.
    targets: 2,
  },
  Disclosure: {
    element: <Disclosure title="How to set this up">Steps</Disclosure>,
    targets: 1,
  },
  Drawer: {
    element: (
      <>
        <Drawer
          title="Session"
          onClose={() => undefined}
          footer={<Button variant="secondary">Copy JSON</Button>}
        >
          Fields
        </Drawer>
        <Drawer inline title="Inline" onClose={() => undefined}>
          Fields
        </Drawer>
      </>
    ),
    targets: 3,
  },
  DropZone: {
    element: <DropZone onFiles={() => undefined} />,
    interact: async () => {
      fireEvent.dragEnter(window, { dataTransfer: { types: ["Files"], files: [] } });
      expect(await screen.findByRole("region", { name: "Drop files to upload" })).toBeTruthy();
    },
    targets: 0,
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
    targets: 1,
  },
  FieldGroup: {
    element: (
      <FieldGroup legend="When">
        <Input label="Starts" />
      </FieldGroup>
    ),
    targets: 1,
  },
  FieldRow: {
    element: (
      <FieldRow>
        <Input label="Date" />
        <Input label="Time" />
      </FieldRow>
    ),
    targets: 2,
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
    targets: 3,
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
    targets: 3,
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
    targets: 4,
  },
  LoadingState: {
    element: <LoadingState label="Loading files" rows={2} slowMessage="This is taking longer." />,
    targets: 0,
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
    targets: 1,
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
    targets: 1,
  },
  EmptyState: {
    element: <EmptyState title="No files yet" action={<Button>Upload files</Button>} />,
    targets: 1,
  },
  Field: {
    element: (
      <Field label="Name" hint="Your full name">
        <Input />
      </Field>
    ),
    targets: 1,
  },
  Icon: { element: <Icon name="files" />, targets: 0 },
  IconButton: {
    element: (
      <>
        <IconButton label="Files" icon={<Icon name="files" />} />
        <IconButton label="Add" size="lg" variant="primary" icon={<Icon name="plus" />} />
      </>
    ),
    targets: 2,
  },
  IconButtonLink: {
    element: (
      <>
        <IconButtonLink href="/a" label="Download" icon={<Icon name="download" />} />
        <IconButtonLink href="/b" label="Open" size="lg" icon={<Icon name="files" />} />
      </>
    ),
    targets: 2,
  },
  ItemLink: {
    element: (
      <>
        <ItemLink state="available" title="Pasta night" moduleName="Notes" href="/notes/1" />
        <ItemLink state="switched-off" moduleName="Notes" />
        <ItemLink state="not-available" moduleName="Notes" />
      </>
    ),
    // Only the available chip is a target.
    targets: 1,
  },
  Input: {
    element: (
      <>
        <Input label="Email" iconLeft={<Icon name="search" size={14} />} />
        <Input aria-label="Large" size="lg" />
      </>
    ),
    targets: 2,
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
    // The textarea, the send button and two options.
    targets: 4,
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
    targets: 0,
  },
  MentionTextarea: {
    element: <MentionTextareaHarness />,
    interact: async (user) => {
      await user.type(screen.getByRole("combobox", { name: "Message" }), "@");
      expect(screen.getAllByRole("option")).toHaveLength(2);
    },
    targets: 3,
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
    targets: 1,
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
      // Radix shows the tooltip after its hover delay.
      expect(await screen.findByRole("tooltip")).toBeTruthy();
    },
    targets: 3,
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
    targets: 6,
  },
  Menu: {
    element: (
      <>
        <Menu trigger={<Button variant="secondary">Actions</Button>} items={menuItems} />
        <Menu trigger="More" items={[{ label: "Copy" }]} />
      </>
    ),
    interact: async (user) => {
      await user.click(screen.getByRole("button", { name: "Actions" }));
      expect(screen.getAllByRole("menuitem").length).toBeGreaterThan(0);
    },
    // Both triggers and the open menu's 3 items; the closed Radix menu renders no items.
    targets: 5,
  },
  MessageAttachment: {
    element: (
      <>
        <MessageAttachment name="report.pdf" url="/files/1" size={84_000} kind="file" />
        <MessageAttachment
          name="cat.jpg"
          url="/files/4"
          size={2_000_000}
          kind="image"
          thumbnailUrl="/files/4/thumbnail"
          onOpen={() => undefined}
        />
        <MessageAttachment name="clip.mp4" url="/files/2" size={5_000_000} kind="video" />
        <MessageAttachment name="song.mp3" url="/files/3" size={3_000_000} kind="audio" />
      </>
    ),
    // The chip, the thumbnail button, and each player's Download link.
    targets: 4,
  },
  ChatMessage: {
    element: (
      <ChatMessage
        own
        sender={{ name: "Ada Lovelace" }}
        time="14:02"
        dateTime="2026-10-20T14:02:00Z"
        actions={<IconButton label="Message actions" icon={<Icon name="more-horizontal" />} />}
      >
        On my way
      </ChatMessage>
    ),
    // The toolbar the caller puts on the message.
    targets: 1,
  },
  PageHeader: {
    element: (
      <PageHeader
        title="Users"
        back={<IconButtonLink href="/" label="Home" icon={<Icon name="arrow-left" />} />}
        actions={<Button>New</Button>}
      />
    ),
    // The way back and the action.
    targets: 2,
  },
  PageNoticeProvider: {
    element: (
      <PageNoticeProvider notice={<Alert tone="warning">Add a second step</Alert>}>
        <PageHeader title="Users" actions={<Button>New</Button>} />
      </PageNoticeProvider>
    ),
    targets: 1,
  },
  Pagination: {
    element: <Pagination summary="Showing 50 events" hasPrevious hasNext />,
    targets: 2,
  },
  MarkdownEditor: {
    element: (
      <MarkdownEditor
        label="Text"
        value={"Buy **milk**, see [the plan](/plan)"}
        onChange={() => undefined}
      />
    ),
    interact: async (user) => {
      await user.click(screen.getByRole("button", { name: "Link" }));
      expect(screen.getByRole("dialog", { name: "Link" })).toBeTruthy();
    },
    // 8 toolbar buttons, the content link, and the dialog's field, close, Cancel and Save link.
    targets: 13,
  },
  MarkdownView: {
    element: <MarkdownView value="See [the plan](/plan)" />,
    targets: 1,
  },
  PasswordInput: {
    element: (
      <>
        <PasswordInput label="Password" />
        <PasswordInput label="New password" size="lg" />
      </>
    ),
    targets: 4,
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
    targets: 3,
  },
  ProgressBar: { element: <ProgressBar label="Upload" value={40} />, targets: 0 },
  QrCodePanel: {
    element: (
      <QrCodePanel
        qrCode="data:image/svg+xml;base64,PHN2Zy8+"
        alt="QR code"
        setupKey="JBSWY3DPEHPK3PXP"
      />
    ),
    targets: 0,
  },
  Radio: {
    element: (
      <>
        <Radio name="r" label="One" description="The first" />
        <Radio name="r" aria-label="Two" />
      </>
    ),
    targets: 2,
  },
  RadioGroup: {
    element: (
      <>
        <RadioGroup
          label="Plan"
          options={[
            { value: "a", label: "A" },
            { value: "b", label: "B" },
          ]}
        />
        <RadioGroup
          label="Size"
          direction="row"
          options={[
            { value: "s", label: "S" },
            { value: "m", label: "M" },
          ]}
        />
      </>
    ),
    targets: 4,
  },
  SegmentedControl: {
    element: (
      <SegmentedControl
        aria-label="View"
        options={["List", { value: "grid", label: "Grid", icon: <Icon name="files" size={14} /> }]}
      />
    ),
    targets: 2,
  },
  Select: {
    element: (
      <>
        <Select label="Role" options={["Admin", "User"]} />
        <Select aria-label="Status" size="lg" options={["All"]} />
      </>
    ),
    targets: 2,
  },
  SelectMenu: {
    element: (
      <SelectMenu
        label="Resource"
        value="media"
        onChange={() => undefined}
        options={[
          { value: "media", label: "Media", description: "Local folder" },
          { value: "nas", label: "NAS" },
        ]}
      />
    ),
    interact: async (user) => {
      await user.click(screen.getByRole("combobox", { name: "Resource" }));
      expect(screen.getAllByRole("option")).toHaveLength(2);
    },
    targets: 3,
  },
  Sidebar: {
    element: (
      <>
        <Sidebar sections={sections} activeId="files" />
        <Sidebar sections={sections} collapsed />
      </>
    ),
    targets: 4,
  },
  Switch: {
    element: (
      <>
        <Switch label="Notifications" description="By email" />
        <Switch aria-label="Dark mode" size="sm" />
      </>
    ),
    targets: 2,
  },
  TabPanel: {
    element: (
      <TabPanel tabsId="t" value="General">
        Panel
      </TabPanel>
    ),
    targets: 0,
  },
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
          tabs={[
            { value: "profile", label: "Profile", href: "/settings/profile" },
            { value: "keys", label: "Keys", href: "/settings/keys" },
          ]}
        />
      </>
    ),
    targets: 4,
  },
  Tag: {
    element: (
      <>
        <Tag selected onClick={() => undefined} count={3}>
          Failed
        </Tag>
        <Tag onRemove={() => undefined}>Files</Tag>
        <Tag onClick={() => undefined} onRemove={() => undefined}>
          Photos
        </Tag>
        <Tag>Static</Tag>
      </>
    ),
    targets: 4,
  },
  Textarea: { element: <Textarea label="Notes" />, targets: 1 },
  Timeline: {
    element: (
      <Timeline
        groups={[
          {
            heading: "Today",
            items: [
              {
                actor: "Ada",
                title: "signed in",
                time: "14:02",
                dateTime: "2026-10-20T14:02:00Z",
                action: <Button variant="ghost">Details</Button>,
              },
            ],
          },
        ]}
      />
    ),
    targets: 1,
  },
  Toast: {
    element: (
      <Toast title="Link revoked" action={<Button>Undo</Button>} onClose={() => undefined} />
    ),
    targets: 2,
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
    // The trigger, the toast's action and its dismiss button.
    targets: 3,
  },
  Tooltip: {
    element: (
      <Tooltip content="Export CSV">
        <IconButton label="Export" icon={<Icon name="download" />} />
      </Tooltip>
    ),
    interact: async (user) => {
      await user.tab();
      expect(screen.getByRole("tooltip")).toBeTruthy();
    },
    targets: 1,
  },
  Topbar: {
    element: (
      <Topbar
        left={<Breadcrumbs items={[{ label: "Users", href: "/users" }, { label: "Ada" }]} />}
        right={<IconButton label="Help" icon={<Icon name="info" />} />}
      />
    ),
    targets: 2,
  },
  UploadQueue: {
    element: (
      <UploadQueue
        items={[
          { id: "1", name: "report.pdf", bytesSent: 10, bytesTotal: 40, state: "uploading" },
          { id: "2", name: "photo.jpg", bytesSent: 5, bytesTotal: 40, state: "paused" },
        ]}
        onPause={() => undefined}
        onResume={() => undefined}
        onCancel={() => undefined}
        onClose={() => undefined}
      />
    ),
    // Collapse and close; pause and cancel; resume and cancel.
    targets: 6,
  },
};

function isComponent(name: string, value: unknown): boolean {
  if (!/^[A-Z]/.test(name)) return false;
  return (
    typeof value === "function" ||
    (typeof value === "object" && value !== null && "$$typeof" in value)
  );
}

const brandExports = new Set(Object.keys(brand));
const exportedComponents = Object.entries(designSystem)
  .filter(([name, value]) => isComponent(name, value) && !brandExports.has(name))
  .map(([name]) => name);

async function noInteraction(): Promise<void> {
  // Nothing to open.
}

describe("hasTouchTarget", () => {
  it.each([
    ["h-control-md", true],
    ["min-h-row", true],
    ["size-control-lg", true],
    ["relative hit-area", true],
    ["hit-area", false],
    ["h-8", false],
    ["relative", false],
  ] as const)("judges a button with %j: %s", (classes, expected) => {
    render(
      <button type="button" className={classes}>
        Go
      </button>,
    );
    expect(hasTouchTarget(screen.getByRole("button"))).toBe(expected);
  });

  it("takes a checkbox's label row, and a text input's box", () => {
    render(
      <>
        <label className="min-h-control-md">
          <input type="checkbox" /> Row
        </label>
        <label>
          <input type="checkbox" /> Bare
        </label>
        <div className="h-control-md">
          <input aria-label="Boxed" />
        </div>
      </>,
    );
    const [row, bare] = screen.getAllByRole("checkbox");
    expect(hasTouchTarget(row!)).toBe(true);
    expect(hasTouchTarget(bare!)).toBe(false);
    expect(hasTouchTarget(screen.getByRole("textbox", { name: "Boxed" }))).toBe(true);
  });

  it("exempts a link in formatted text only", () => {
    render(
      <>
        <p data-nha-prose="">
          See <a href="/plan">the plan</a>
        </p>
        <a href="/home">Home</a>
      </>,
    );
    expect(hasTouchTarget(screen.getByRole("link", { name: "the plan" }))).toBe(true);
    expect(hasTouchTarget(screen.getByRole("link", { name: "Home" }))).toBe(false);
  });
});

describe("44px touch targets of every exported component", () => {
  it("has a case for every exported component, and no case for anything else", () => {
    expect(exportedComponents.toSorted()).toEqual(Object.keys(cases).toSorted());
  });

  it.each(exportedComponents)("%s: every tappable element is at least 44px", async (name) => {
    const testCase = cases[name];
    if (testCase === undefined)
      throw new Error(`Add a case for ${name} to test/touch-targets.test.tsx.`);
    const user = userEvent.setup();
    render(testCase.element);
    await (testCase.interact ?? noInteraction)(user);
    const tappable = Array.from(document.body.querySelectorAll(TAPPABLE));
    expect(tappable.length).toBeGreaterThanOrEqual(testCase.targets);
    expect(tappable.filter((element) => !hasTouchTarget(element)).map(describeElement)).toEqual([]);
  });
});

/** The component sources: src/ without the brand marks, which hold no controls. */
function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return entry === "brand" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry) ? [path] : [];
  });
}

describe("removed sizes", () => {
  it("no component file mentions a size under 44px that no longer exists", () => {
    const source = join(import.meta.dirname, "../src");
    const files = sourceFiles(source);
    expect(files.length).toBeGreaterThan(0);
    const removed = /control-xs|control-sm|row-compact/;
    expect(files.filter((file) => removed.test(readFileSync(file, "utf8")))).toEqual([]);
  });
});
