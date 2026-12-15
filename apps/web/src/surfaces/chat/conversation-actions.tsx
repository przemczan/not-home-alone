import { ROOM_NAME_MAX_LENGTH, type ChatConversation } from "@nothomealone/contracts";
import {
  Alert,
  Avatar,
  AvatarStack,
  Button,
  Dialog,
  Drawer,
  Icon,
  IconButton,
  Input,
  Menu,
  cn,
  type IconName,
  useMediaQuery,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  useAddMembers,
  useDeleteConversation,
  useLeaveConversation,
  useRenameConversation,
} from "../../api/chat.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { SIDE_BAR_QUERY } from "../../shell/side-bar-query.ts";
import { separatesDanger, withDangerApart } from "./danger-apart.ts";
import { MemberPicker } from "./member-picker.tsx";
import { chatPath } from "./paths.ts";
import { useChatMembers } from "./use-chat-members.ts";
import { useStartDirectMessage } from "./use-start-direct-message.ts";

type Open = "rename" | "delete" | "members" | "leave";

/** One of a conversation's actions, as the header's menu and the phone's sheet list them. */
interface Action {
  readonly key: Open | "pins";
  readonly icon: IconName;
  readonly danger?: boolean;
}

/**
 * The right of a conversation's header: from 1024px the members' avatars, which open Members, and
 * the actions, each offered only as its `can` flag allows: Members, which a private room or direct
 * message lists for anyone in it, read-only without the right to add more; Pinned messages;
 * Rename, Leave and Delete. From 768px the actions are a menu, on a phone a sheet.
 */
export function ConversationActions({
  conversation,
  onShowPins,
}: {
  readonly conversation: ChatConversation;
  readonly onShowPins: () => void;
}) {
  const { t } = useTranslation("chat");
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  const [open, setOpen] = useState<Open | undefined>(undefined);
  const { can } = conversation;
  const hasMembers = conversation.memberIds.length > 0;

  function close() {
    setOpen(undefined);
  }

  function choose(key: Action["key"]) {
    if (key === "pins") onShowPins();
    else setOpen(key);
  }

  const actions: Action[] = [
    ...(hasMembers || can.addMembers ? [{ key: "members", icon: "users" } as const] : []),
    ...(conversation.pinnedCount > 0 ? [{ key: "pins", icon: "pin" } as const] : []),
    ...(can.rename ? [{ key: "rename", icon: "pencil" } as const] : []),
    ...(can.leave ? [{ key: "leave", icon: "log-out", danger: true } as const] : []),
    ...(can.delete ? [{ key: "delete", icon: "trash-2", danger: true } as const] : []),
  ];
  if (actions.length === 0) return null;
  const trigger = (
    <IconButton
      label={t("actions.menu")}
      variant="ghost"
      icon={<Icon name="more-horizontal" size={20} />}
    />
  );

  return (
    <>
      {conversation.kind === "direct" || !hasMembers ? null : (
        <MembersButton
          conversation={conversation}
          onClick={() => {
            setOpen("members");
          }}
        />
      )}
      {wide ? (
        <Menu
          align="end"
          width={220}
          trigger={trigger}
          items={withDangerApart(
            actions.map((action) => ({
              label: t(`actions.${action.key}`),
              icon: <Icon name={action.icon} size={14} />,
              danger: action.danger === true,
              onSelect: () => {
                choose(action.key);
              },
            })),
          )}
        />
      ) : (
        <ActionsSheet conversation={conversation} actions={actions} onChoose={choose} />
      )}
      {open === "rename" ? <RenameDialog conversation={conversation} onClose={close} /> : null}
      {open === "delete" ? <DeleteDialog conversationId={conversation.id} onClose={close} /> : null}
      {open === "leave" ? <LeaveDialog conversationId={conversation.id} onClose={close} /> : null}
      <MembersDrawer conversation={conversation} open={open === "members"} onClose={close} />
    </>
  );
}

/** The first three members' avatars and how many there are, from 1024px; opens Members. */
function MembersButton({
  conversation,
  onClick,
}: {
  readonly conversation: ChatConversation;
  readonly onClick: () => void;
}) {
  const { t } = useTranslation("chat");
  const { memberOf, viewerId } = useChatMembers();
  const count = conversation.memberIds.length;
  const shown = conversation.memberIds
    .filter((memberId) => memberId !== viewerId)
    .flatMap((memberId) => {
      const member = memberOf(memberId);
      return member === undefined ? [] : [member];
    })
    .slice(0, 3);
  return (
    <button
      type="button"
      aria-label={t("members.open", { count })}
      onClick={onClick}
      className="hidden h-control-md cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent pr-3 pl-2 type-label text-muted-foreground transition-colors duration-fast ease-out hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:inline-flex"
    >
      <AvatarStack
        label=""
        max={3}
        members={shown.map((member) => ({
          id: member.id,
          name: member.displayName,
          color: member.colour,
          ...(member.avatarUrl === null ? {} : { src: member.avatarUrl }),
        }))}
      />
      {count}
    </button>
  );
}

/** The actions as a sheet from the bottom, on a phone, under the conversation's name. */
function ActionsSheet({
  conversation,
  actions,
  onChoose,
}: {
  readonly conversation: ChatConversation;
  readonly actions: readonly Action[];
  readonly onChoose: (key: Action["key"]) => void;
}) {
  const { t } = useTranslation("chat");
  const { conversationName } = useChatMembers();
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton
        label={t("actions.menu")}
        variant="ghost"
        icon={<Icon name="more-horizontal" size={20} />}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
      />
      <Drawer
        open={open}
        placement="bottom"
        title={conversationName(conversation)}
        description={
          conversation.memberIds.length === 0
            ? t(`kind.${conversation.kind}`)
            : t("actions.about", {
                kind: t(`kind.${conversation.kind}`),
                members: t("members.count", { count: conversation.memberIds.length }),
              })
        }
        closeLabel={t("dialog.close")}
        onClose={() => {
          setOpen(false);
        }}
      >
        <ul className="m-0 flex list-none flex-col p-0">
          {actions.map((action, index) => [
            separatesDanger(actions, index) ? (
              <li
                key={`${action.key}-separator`}
                role="separator"
                className="my-1 h-px bg-border"
              />
            ) : null,
            <li key={action.key}>
              <button
                type="button"
                className={cn(
                  "flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-sm border-0 bg-transparent px-2 text-left type-body hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring",
                  action.danger === true ? "text-destructive-text" : "text-foreground",
                )}
                onClick={() => {
                  setOpen(false);
                  onChoose(action.key);
                }}
              >
                <Icon name={action.icon} size={20} />
                {t(`actions.${action.key}`)}
              </button>
            </li>,
          ])}
        </ul>
      </Drawer>
    </>
  );
}

/** A room's new name; rendered only while open, starting from its name now. */
function RenameDialog({
  conversation,
  onClose,
}: {
  readonly conversation: ChatConversation;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const formId = useId();
  const [name, setName] = useState(conversation.name ?? "");
  const [needsName, setNeedsName] = useState(false);
  const rename = useRenameConversation(conversation.id);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "") {
      setNeedsName(true);
      return;
    }
    rename.mutate(trimmed, { onSuccess: onClose });
  }

  return (
    <Dialog
      open
      title={t("rename.title")}
      closeLabel={t("dialog.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("dialog.cancel")}
          </Button>
          <Button type="submit" form={formId} loading={rename.isPending}>
            {t("rename.save")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          label={t("new.name")}
          autoComplete="off"
          maxLength={ROOM_NAME_MAX_LENGTH}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setNeedsName(false);
          }}
        />
        {needsName ? <Alert tone="danger">{t("new.needsName")}</Alert> : null}
        {rename.isError ? (
          <Alert tone="danger">{t(commonErrorKey(rename.error), { ns: "common" })}</Alert>
        ) : null}
      </form>
    </Dialog>
  );
}

/**
 * A confirmation that, once given, deletes the room or leaves it, then leads back to the
 * conversations. Not mutate's onSuccess: the conversation's own hidden event may reach this tab
 * before the answer does and replace this screen, and an unmounted mutate calls nothing.
 */
function ConfirmDialog({
  title,
  body,
  confirm,
  pending,
  failed,
  onConfirm,
  onClose,
}: {
  readonly title: string;
  readonly body: string;
  readonly confirm: string;
  readonly pending: boolean;
  readonly failed: boolean;
  readonly onConfirm: () => Promise<unknown>;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const navigate = useNavigate();
  return (
    <Dialog
      open
      tone="danger"
      title={title}
      description={body}
      closeLabel={t("dialog.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("dialog.cancel")}
          </Button>
          <Button
            variant="danger"
            loading={pending}
            onClick={() => {
              void onConfirm().then(
                () => navigate({ to: chatPath }),
                // The dialog shows the failure.
                () => undefined,
              );
            }}
          >
            {confirm}
          </Button>
        </>
      }
    >
      {failed ? <Alert tone="danger">{t("dialog.failed")}</Alert> : null}
    </Dialog>
  );
}

function DeleteDialog({
  conversationId,
  onClose,
}: {
  readonly conversationId: string;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const remove = useDeleteConversation(conversationId);
  return (
    <ConfirmDialog
      title={t("delete.title")}
      body={t("delete.body")}
      confirm={t("delete.confirm")}
      pending={remove.isPending}
      failed={remove.isError}
      onConfirm={() => remove.mutateAsync()}
      onClose={onClose}
    />
  );
}

function LeaveDialog({
  conversationId,
  onClose,
}: {
  readonly conversationId: string;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const leave = useLeaveConversation(conversationId);
  return (
    <ConfirmDialog
      title={t("leave.title")}
      body={t("leave.body")}
      confirm={t("leave.confirm")}
      pending={leave.isPending}
      failed={leave.isError}
      onConfirm={() => leave.mutateAsync()}
      onClose={onClose}
    />
  );
}

/**
 * Who is in a private room or direct message, removed members marked, each other member with a
 * button that opens the direct message with them; with the right to, a checkbox for each member
 * not in it yet, and Add.
 */
function MembersDrawer({
  conversation,
  open,
  onClose,
}: {
  readonly conversation: ChatConversation;
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  const { memberOf, nameOf, others, viewerId } = useChatMembers();
  const { opening, start } = useStartDirectMessage();
  const [picked, setPicked] = useState<readonly string[]>([]);
  const add = useAddMembers(conversation.id);
  const addable = others.filter((member) => !conversation.memberIds.includes(member.id));

  function close() {
    setPicked([]);
    add.reset();
    onClose();
  }

  return (
    <Drawer
      open={open}
      title={t("members.title")}
      description={t("members.count", { count: conversation.memberIds.length })}
      closeLabel={t("dialog.close")}
      onClose={close}
      placement={wide ? "right" : "bottom"}
      footer={
        conversation.can.addMembers ? (
          <Button
            disabled={picked.length === 0}
            loading={add.isPending}
            onClick={() => {
              add.mutate(picked, {
                onSuccess: () => {
                  setPicked([]);
                },
              });
            }}
          >
            {t("members.add")}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-6">
        <ul aria-label={t("members.title")} className="m-0 flex list-none flex-col gap-2 p-0">
          {conversation.memberIds.map((memberId) => {
            const member = memberOf(memberId);
            return (
              <li key={memberId} className="flex min-h-row items-center gap-3">
                <Avatar
                  name={nameOf(memberId)}
                  {...(member === undefined ? {} : { color: member.colour })}
                  {...(member === undefined || member.avatarUrl === null
                    ? {}
                    : { src: member.avatarUrl })}
                />
                <span className="min-w-0 flex-1 type-body text-foreground">{nameOf(memberId)}</span>
                {memberId === viewerId || member?.state !== "active" ? null : (
                  <IconButton
                    variant="ghost"
                    label={t("direct.message", { name: member.displayName })}
                    icon={
                      opening === memberId ? (
                        <Icon name="loader-circle" size={20} className="animate-spin" />
                      ) : (
                        <Icon name="message-circle" size={20} />
                      )
                    }
                    aria-busy={opening === memberId ? true : undefined}
                    onClick={() => {
                      start({ id: memberId, name: member.displayName });
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
        {conversation.can.addMembers ? (
          <MemberPicker
            label={t("members.addTitle")}
            members={addable}
            picked={picked}
            onChange={setPicked}
          />
        ) : null}
        {add.isError ? (
          <Alert tone="danger">{t(commonErrorKey(add.error), { ns: "common" })}</Alert>
        ) : null}
      </div>
    </Drawer>
  );
}
