import { ROOM_NAME_MAX_LENGTH, type ChatConversation } from "@nothomealone/contracts";
import {
  Alert,
  Avatar,
  Button,
  Dialog,
  Drawer,
  Icon,
  IconButton,
  Input,
  Menu,
  type MenuItem,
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
import { MemberPicker } from "./member-picker.tsx";
import { chatPath } from "./paths.ts";
import { useChatMembers } from "./use-chat-members.ts";

type Open = "rename" | "delete" | "members" | "leave";

/**
 * A conversation's actions, each offered only as its `can` flag allows: rename, delete, leave,
 * and its members, which a private room or direct message lists for anyone in it, read-only
 * without the right to add more. Nothing is offered when nothing is allowed.
 */
export function ConversationActions({ conversation }: { readonly conversation: ChatConversation }) {
  const { t } = useTranslation("chat");
  const [open, setOpen] = useState<Open | undefined>(undefined);
  const { can } = conversation;
  const hasMembers = conversation.memberIds.length > 0;

  function close() {
    setOpen(undefined);
  }

  function item(key: Open, icon: "pencil" | "trash-2" | "users" | "log-out", danger = false) {
    return {
      label: t(`actions.${key}`),
      icon: <Icon name={icon} size={14} />,
      danger,
      onSelect: () => {
        setOpen(key);
      },
    } satisfies MenuItem;
  }

  const items: MenuItem[] = [
    ...(hasMembers || can.addMembers ? [item("members", "users")] : []),
    ...(can.rename ? [item("rename", "pencil")] : []),
    ...(can.leave ? [item("leave", "log-out", true)] : []),
    ...(can.delete ? [item("delete", "trash-2", true)] : []),
  ];
  if (items.length === 0) return null;

  return (
    <>
      <Menu
        align="end"
        width={220}
        items={items}
        trigger={
          <IconButton
            label={t("actions.menu")}
            variant="ghost"
            icon={<Icon name="more-horizontal" size={16} />}
          />
        }
      />
      {open === "rename" ? <RenameDialog conversation={conversation} onClose={close} /> : null}
      {open === "delete" ? <DeleteDialog conversationId={conversation.id} onClose={close} /> : null}
      {open === "leave" ? <LeaveDialog conversationId={conversation.id} onClose={close} /> : null}
      <MembersDrawer conversation={conversation} open={open === "members"} onClose={close} />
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
 * Who is in a private room or direct message, removed members marked; with the right to, a
 * checkbox for each member not in it yet, and Add.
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
  const { memberOf, nameOf, others } = useChatMembers();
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
                <span className="type-body text-foreground">{nameOf(memberId)}</span>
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
