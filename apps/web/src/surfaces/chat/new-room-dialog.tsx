import { ROOM_NAME_MAX_LENGTH, type ChatConversation } from "@nothomealone/contracts";
import { Alert, FormDialog, Input, Switch } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCreatePrivateRoom, useCreateRoom } from "../../api/chat.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { MemberPicker } from "./member-picker.tsx";
import { conversationPath } from "./paths.ts";
import { useChatMembers } from "./use-chat-members.ts";

/**
 * A new room, in a FormDialog: its name, and, switched to private, the members besides the member
 * making it. A family room is seen by everyone with view; a private room by its members alone.
 * Rendered only while open; the room opens once it is made.
 */
export function NewRoomDialog({ onClose }: { readonly onClose: () => void }) {
  const { t } = useTranslation("chat");
  const navigate = useNavigate();
  const { others } = useChatMembers();
  const [name, setName] = useState("");
  const [isPrivate, setPrivate] = useState(false);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [missing, setMissing] = useState<"name" | "members" | undefined>(undefined);
  const createRoom = useCreateRoom();
  const createPrivateRoom = useCreatePrivateRoom();
  const create = isPrivate ? createPrivateRoom : createRoom;

  function open(conversation: ChatConversation) {
    onClose();
    void navigate({ to: conversationPath(conversation.id) });
  }

  function submit() {
    const trimmed = name.trim();
    if (trimmed === "") {
      setMissing("name");
      return;
    }
    if (!isPrivate) {
      createRoom.mutate(trimmed, { onSuccess: open });
      return;
    }
    if (picked.length === 0) {
      setMissing("members");
      return;
    }
    createPrivateRoom.mutate({ name: trimmed, memberIds: picked }, { onSuccess: open });
  }

  return (
    <FormDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t("new.roomTitle")}
      description={t(isPrivate ? "new.privateHint" : "new.roomHint")}
      primary={{ label: t("new.create"), loading: create.isPending }}
      cancelLabel={t("dialog.cancel")}
      closeLabel={t("dialog.close")}
      error={
        create.isError ? (
          <Alert tone="danger">{t(commonErrorKey(create.error), { ns: "common" })}</Alert>
        ) : null
      }
      onSubmit={submit}
    >
      <Input
        label={t("new.name")}
        autoComplete="off"
        maxLength={ROOM_NAME_MAX_LENGTH}
        value={name}
        error={missing === "name" ? t("new.needsName") : undefined}
        onChange={(event) => {
          setName(event.target.value);
          setMissing(undefined);
        }}
      />
      <Switch
        label={t("new.private")}
        checked={isPrivate}
        onChange={(checked) => {
          setPrivate(checked);
          setMissing(undefined);
        }}
      />
      {isPrivate ? (
        <MemberPicker
          label={t("new.members")}
          members={others}
          picked={picked}
          error={missing === "members" ? t("new.needsMembers") : undefined}
          onChange={(next) => {
            setPicked(next);
            setMissing(undefined);
          }}
        />
      ) : null}
    </FormDialog>
  );
}
