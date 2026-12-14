import { ROOM_NAME_MAX_LENGTH, type ChatConversation } from "@nothomealone/contracts";
import { Alert, Button, Dialog, Input, Select } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCreatePrivateRoom, useCreateRoom, useOpenDirectMessage } from "../../api/chat.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { MemberPicker } from "./member-picker.tsx";
import { conversationPath } from "./paths.ts";
import { useChatMembers } from "./use-chat-members.ts";

/** Opens a conversation once it is made or found. */
function useOpenConversation(): (conversation: ChatConversation) => void {
  const navigate = useNavigate();
  return (conversation) => {
    void navigate({ to: conversationPath(conversation.id) });
  };
}

/** A family room, which everyone with view sees: its name. Rendered only while open. */
export function NewRoomDialog({ onClose }: { readonly onClose: () => void }) {
  const { t } = useTranslation("chat");
  const formId = useId();
  const [name, setName] = useState("");
  const [needsName, setNeedsName] = useState(false);
  const create = useCreateRoom();
  const open = useOpenConversation();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "") {
      setNeedsName(true);
      return;
    }
    create.mutate(trimmed, { onSuccess: open });
  }

  return (
    <Dialog
      open
      title={t("new.roomTitle")}
      description={t("new.roomHint")}
      closeLabel={t("dialog.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("dialog.cancel")}
          </Button>
          <Button type="submit" form={formId} loading={create.isPending}>
            {t("new.create")}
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
        {create.isError ? (
          <Alert tone="danger">{t(commonErrorKey(create.error), { ns: "common" })}</Alert>
        ) : null}
      </form>
    </Dialog>
  );
}

/** A private room: its name and the members besides the member making it. */
export function NewPrivateRoomDialog({ onClose }: { readonly onClose: () => void }) {
  const { t } = useTranslation("chat");
  const formId = useId();
  const { others } = useChatMembers();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [missing, setMissing] = useState<"name" | "members" | undefined>(undefined);
  const create = useCreatePrivateRoom();
  const open = useOpenConversation();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "") {
      setMissing("name");
      return;
    }
    if (picked.length === 0) {
      setMissing("members");
      return;
    }
    create.mutate({ name: trimmed, memberIds: picked }, { onSuccess: open });
  }

  return (
    <Dialog
      open
      title={t("new.privateRoomTitle")}
      description={t("new.privateRoomHint")}
      closeLabel={t("dialog.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("dialog.cancel")}
          </Button>
          <Button type="submit" form={formId} loading={create.isPending}>
            {t("new.create")}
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
            setMissing(undefined);
          }}
        />
        <MemberPicker
          label={t("new.members")}
          members={others}
          picked={picked}
          onChange={(next) => {
            setPicked(next);
            setMissing(undefined);
          }}
        />
        {missing === "name" ? <Alert tone="danger">{t("new.needsName")}</Alert> : null}
        {missing === "members" ? <Alert tone="danger">{t("new.needsMembers")}</Alert> : null}
        {create.isError ? (
          <Alert tone="danger">{t(commonErrorKey(create.error), { ns: "common" })}</Alert>
        ) : null}
      </form>
    </Dialog>
  );
}

/** A direct message with another member: theirs is opened when they already have one. */
export function NewDirectMessageDialog({ onClose }: { readonly onClose: () => void }) {
  const { t } = useTranslation("chat");
  const formId = useId();
  const { others } = useChatMembers();
  const [memberId, setMemberId] = useState("");
  const [needsMember, setNeedsMember] = useState(false);
  const openDirect = useOpenDirectMessage();
  const open = useOpenConversation();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (memberId === "") {
      setNeedsMember(true);
      return;
    }
    openDirect.mutate(memberId, { onSuccess: open });
  }

  return (
    <Dialog
      open
      title={t("new.directMessageTitle")}
      closeLabel={t("dialog.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("dialog.cancel")}
          </Button>
          <Button type="submit" form={formId} loading={openDirect.isPending}>
            {t("new.open")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Select
          label={t("new.member")}
          placeholder={t("new.pickMember")}
          value={memberId}
          options={others.map((member) => ({ value: member.id, label: member.displayName }))}
          onChange={(value) => {
            setMemberId(value);
            setNeedsMember(false);
          }}
        />
        {needsMember ? <Alert tone="danger">{t("new.needsMember")}</Alert> : null}
        {openDirect.isError ? (
          <Alert tone="danger">{t(commonErrorKey(openDirect.error), { ns: "common" })}</Alert>
        ) : null}
      </form>
    </Dialog>
  );
}
