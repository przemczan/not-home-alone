import {
  CHAT_MODULE_KEY,
  MESSAGE_TEXT_MAX_LENGTH,
  problemTypes,
  type ChatConversation,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  FormDialog,
  ItemLink,
  RadioGroup,
  Textarea,
  useToast,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiProblem } from "../../api/client.ts";
import { useConversations, usePostMessage } from "../../api/chat.ts";
import { useModules } from "../../api/modules.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import type { ItemActionDialogProps } from "../../shell/surfaces.ts";
import { moduleAccess } from "../../shell/surfaces.ts";
import { useOnline } from "../../shell/use-online.ts";
import { conversationPath } from "./paths.ts";
import { useChatMembers } from "./use-chat-members.ts";

/** Why the member can't send from chat any more, the dialog being open: undefined while they can. */
type Blocked = "switched-off" | "cant-post" | undefined;

/** Chat switched off, or the member's permission on it dropped below edit, while the dialog is open. */
function useBlocked(): Blocked {
  const modules = useModules();
  if (!modules.isSuccess) return undefined;
  const all = modules.data.modules;
  const access = moduleAccess(CHAT_MODULE_KEY, all);
  if (access === "switched-off") return "switched-off";
  const permission = all.find((entry) => entry.key === CHAT_MODULE_KEY)?.permission;
  return access === "open" && permission === "edit" ? undefined : "cant-post";
}

/** The `chat` key of a refused send's words, or undefined for one only `common` explains. */
function sendErrorKey(error: unknown): string | undefined {
  if (
    error instanceof ApiProblem &&
    error.problem.type === problemTypes.validationFailed &&
    (error.problem.reasons ?? []).includes("link-not-available")
  ) {
    return "sendToChat.linkNotAvailable";
  }
  switch (problemTypeOf(error)) {
    case problemTypes.conversationClosed:
      return "sendToChat.closed";
    case problemTypes.moduleSwitchedOff:
      return "sendToChat.switchedOff";
    case problemTypes.modulePermissionTooLow:
      return "sendToChat.cantPost";
    default:
      return undefined;
  }
}

/** Rooms first, General at their top, then direct messages, as the chat list orders them. */
function ordered(conversations: readonly ChatConversation[]) {
  const rooms = conversations.filter((conversation) => conversation.kind !== "direct");
  return {
    rooms: [
      ...rooms.filter((room) => room.kind === "general"),
      ...rooms.filter((room) => room.kind !== "general"),
    ],
    people: conversations.filter((conversation) => conversation.kind === "direct"),
  };
}

/**
 * Chat's item action (docs/chat/spec.md › Send to chat): sends a message holding a link to another
 * module's item to one of the conversations the member may post in, with optional text. General
 * is chosen first. Sent, it closes and a toast offers to open the conversation; the member stays
 * on the item. Chat switched off, or the member's permission on it lowered, while it is open, it
 * says so and sends nothing.
 */
export function SendToChatDialog({ link, title, suggestedText, onClose }: ItemActionDialogProps) {
  const { t } = useTranslation("chat");
  const toast = useToast();
  const navigate = useNavigate();
  const online = useOnline();
  const blocked = useBlocked();
  const conversations = useConversations();
  const { conversationName } = useChatMembers();
  const postable = (conversations.data?.conversations ?? []).filter(
    (conversation) => conversation.can.post,
  );
  const { rooms, people } = ordered(postable);
  const [picked, setPicked] = useState<string | undefined>(undefined);
  // General until the member picks another, once the list is there.
  const chosen = postable.find((conversation) => conversation.id === picked) ?? rooms[0];
  const [text, setText] = useState(suggestedText ?? "");
  const post = usePostMessage(chosen?.id ?? "");

  function showSent(conversation: ChatConversation) {
    const id = toast.show({
      tone: "success",
      title: t("sendToChat.sent", { conversation: conversationName(conversation) }),
      action: (
        <Button
          variant="ghost"
          onClick={() => {
            toast.dismiss(id);
            void navigate({ to: conversationPath(conversation.id) });
          }}
        >
          {t("sendToChat.openChat")}
        </Button>
      ),
    });
  }

  function send() {
    if (chosen === undefined) return;
    const conversation = chosen;
    post.mutate(
      { text: text.trim(), link },
      {
        onSuccess: () => {
          onClose();
          showSent(conversation);
        },
      },
    );
  }

  // Another conversation may take what this one refused, so its error goes; a send in flight is
  // kept, as resetting it would drop its onSuccess.
  function pick(conversationId: string) {
    setPicked(conversationId);
    if (post.isError) post.reset();
  }

  const options = (list: readonly ChatConversation[]) =>
    list.map((conversation) => ({
      value: conversation.id,
      label: <span className="wrap-anywhere">{conversationName(conversation)}</span>,
    }));

  function conversationsPart() {
    if (conversations.isError) return <Alert tone="danger">{t("sendToChat.loadFailed")}</Alert>;
    if (!conversations.isSuccess) return null;
    if (postable.length === 0) return <Alert tone="info">{t("sendToChat.noConversations")}</Alert>;
    return (
      <div role="group" aria-label={t("sendToChat.conversation")} className="flex flex-col gap-4">
        {rooms.length > 0 ? (
          <RadioGroup
            label={t("sendToChat.rooms")}
            value={chosen?.id ?? ""}
            onChange={pick}
            options={options(rooms)}
          />
        ) : null}
        {people.length > 0 ? (
          <RadioGroup
            label={t("sendToChat.people")}
            value={chosen?.id ?? ""}
            onChange={pick}
            options={options(people)}
          />
        ) : null}
      </div>
    );
  }

  const errorKey = post.isError ? sendErrorKey(post.error) : undefined;

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("sendToChat.title")}
      primary={{
        label: t("sendToChat.send"),
        loading: post.isPending,
        disabled: !online || blocked !== undefined || chosen === undefined,
      }}
      cancelLabel={blocked === undefined ? t("sendToChat.cancel") : t("sendToChat.close")}
      closeLabel={t("sendToChat.close")}
      error={
        post.isError ? (
          <Alert tone="danger">
            {errorKey === undefined ? t(commonErrorKey(post.error), { ns: "common" }) : t(errorKey)}
          </Alert>
        ) : null
      }
      onSubmit={send}
    >
      <ItemLink
        state="available"
        title={title}
        moduleName={t(`${link.module}:name`, { defaultValue: link.module })}
        labels={{ untitled: t("links.untitled", { ns: "common" }) }}
        // A preview of what is sent: the member is on the item already, so it leads nowhere. An
        // available chip needs an href, which the span below leaves out.
        href=""
        renderLink={({ children, className }) => <span className={className}>{children}</span>}
      />
      {blocked === undefined ? (
        <>
          {conversationsPart()}
          <Textarea
            label={t("sendToChat.message")}
            value={text}
            maxLength={MESSAGE_TEXT_MAX_LENGTH}
            rows={3}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
          {online ? null : (
            <p role="status" className="m-0 type-body-sm text-subtle-foreground">
              {t("sendToChat.needsConnection")}
            </p>
          )}
        </>
      ) : (
        <Alert tone="warning">
          {t(blocked === "switched-off" ? "sendToChat.switchedOff" : "sendToChat.cantPost")}
        </Alert>
      )}
    </FormDialog>
  );
}
