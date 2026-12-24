import {
  MESSAGE_FILES_MAX,
  MESSAGE_TEXT_MAX_LENGTH,
  problemTypes,
  type ChatConversation,
  type ChatMessage,
} from "@nothomealone/contracts";
import {
  Alert,
  DropZone,
  emptyMentionValue,
  Icon,
  IconButton,
  MentionTextarea,
  MessageQuote,
  UploadQueue,
  type MentionValue,
} from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { conversationQueryKey, usePostMessage, useSendTyping } from "../../api/chat.ts";
import { ApiProblem } from "../../api/client.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { clearDraft, draftOf, keepDraft } from "./draft-store.ts";
import { storedText } from "./mention-text.ts";
import { MessageSummary, summarised } from "./message-summary.tsx";
import { NewPollDialog } from "./new-poll-dialog.tsx";
import { useChatMembers } from "./use-chat-members.ts";
import { useMessageUploads } from "./use-message-uploads.ts";
import { useUploadQueueLabels } from "./use-upload-queue-labels.ts";

/** True when the post was refused because one of its files can no longer be attached. */
function filesNotUsable(error: unknown): boolean {
  return (
    error instanceof ApiProblem &&
    error.problem.type === problemTypes.validationFailed &&
    (error.problem.reasons ?? []).includes("file-not-usable")
  );
}

/**
 * The box a member writes a message in, with @mentions of those who see the conversation: Enter
 * sends it, Shift+Enter starts a new line. Writing tells the others the member is typing. A reply
 * shows the message it answers above the box, until it is sent or cancelled with its X or Escape.
 * A post refused as closed refetches the conversation, whose screen then says why it takes none.
 * Files attach through the paperclip, or dropped on the page; they upload at once, and Send waits
 * until each has finished or been removed. A poll has a button of its own, which opens its form and
 * leaves what is typed alone. What is typed and not sent stays with the conversation
 * (draft-store.ts) while the member looks at another.
 */
export function Composer({
  conversation,
  replyTo,
  onCancelReply,
}: {
  readonly conversation: ChatConversation;
  /** The message the next one replies to, if any. */
  readonly replyTo: ChatMessage | undefined;
  readonly onCancelReply: () => void;
}) {
  const { t } = useTranslation("chat");
  const queryClient = useQueryClient();
  const members = useChatMembers();
  const [value, setValue] = useState<MentionValue>(
    () => draftOf(conversation.id) ?? emptyMentionValue,
  );
  const box = useRef<HTMLTextAreaElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const post = usePostMessage(conversation.id);
  const sendTyping = useSendTyping(conversation.id);
  const uploads = useMessageUploads();
  const queueLabels = useUploadQueueLabels();
  const [attachAgain, setAttachAgain] = useState(false);
  const [makingPoll, setMakingPoll] = useState(false);
  const text = storedText(value);
  const empty = text === "" && uploads.fileIds.length === 0;
  const canSend = !empty && uploads.ready && !post.isPending;
  const replyToId = replyTo?.id;

  // After the menu that chose Reply gives focus back to its trigger.
  useEffect(() => {
    if (replyToId !== undefined) box.current?.focus();
  }, [replyToId]);

  function send() {
    if (!canSend) return;
    setAttachAgain(false);
    const message = { text, fileIds: uploads.fileIds };
    post.mutate(replyToId === undefined ? message : { ...message, replyToId }, {
      onSuccess: () => {
        setValue(emptyMentionValue);
        clearDraft(conversation.id);
        uploads.clear();
        onCancelReply();
      },
      onError: (error) => {
        if (problemTypeOf(error) === problemTypes.conversationClosed) {
          void queryClient.invalidateQueries({ queryKey: conversationQueryKey(conversation.id) });
        }
        // The text stays; the files are taken off, to be attached again.
        if (filesNotUsable(error)) {
          uploads.clear();
          setAttachAgain(true);
          post.reset();
        }
      },
    });
  }

  function attach(files: readonly File[]) {
    // Only a failed post is cleared: resetting one in flight would drop send()'s callbacks.
    if (post.isError) post.reset();
    setAttachAgain(false);
    uploads.add(files);
  }

  function picked(event: ChangeEvent<HTMLInputElement>) {
    attach(Array.from(event.target.files ?? []));
    // The same file can be picked again, after it was removed.
    event.target.value = "";
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send();
  }

  // The mention list, while open, keeps Enter and Escape for itself.
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Escape" && replyTo !== undefined) {
      event.preventDefault();
      onCancelReply();
      return;
    }
    // An Enter that ends an IME composition picks the word, never sends.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  }

  return (
    <>
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <DropZone
          onFiles={attach}
          label={t("composer.drop")}
          description={t("composer.dropDescription", { max: MESSAGE_FILES_MAX })}
        />
        {attachAgain ? <Alert tone="danger">{t("files.notUsable")}</Alert> : null}
        {uploads.tooMany ? (
          <Alert tone="warning">{t("files.tooMany", { max: MESSAGE_FILES_MAX })}</Alert>
        ) : null}
        {post.isError ? (
          <Alert tone="danger">
            {problemTypeOf(post.error) === problemTypes.conversationClosed
              ? t("composer.closedNow")
              : t(commonErrorKey(post.error), { ns: "common" })}
          </Alert>
        ) : null}
        <div className="rounded-lg border border-solid border-input bg-card shadow-sm transition duration-fast ease-out focus-within:border-ring focus-within:shadow-halo">
          {replyTo === undefined ? null : <ReplyBar message={replyTo} onCancel={onCancelReply} />}
          <UploadQueue
            placement="inline"
            items={uploads.items}
            labels={queueLabels}
            onCancel={uploads.remove}
            onRemove={uploads.remove}
            onRetry={uploads.retry}
            className="mx-1 mt-1"
          />
          <div className="flex items-end gap-1 p-1">
            {/* The paperclip opens it; it is no stop of its own. */}
            <input
              ref={filePicker}
              type="file"
              multiple
              aria-label={t("composer.fileInput")}
              aria-hidden="true"
              tabIndex={-1}
              className="sr-only"
              onChange={picked}
            />
            <IconButton
              variant="ghost"
              label={t("composer.attach")}
              icon={<Icon name="paperclip" size={20} />}
              onClick={() => filePicker.current?.click()}
            />
            <IconButton
              variant="ghost"
              label={t("poll.new")}
              icon={<Icon name="chart-bar-decreasing" size={20} />}
              onClick={() => {
                setMakingPoll(true);
              }}
            />
            <div className="min-w-0 flex-1">
              <MentionTextarea
                ref={box}
                aria-label={t("composer.label")}
                placeholder={t("composer.placeholder", {
                  name: members.conversationName(conversation),
                })}
                listLabel={t("mentions.listLabel")}
                // The composer sits at the foot of the screen: a list below it would scroll the page.
                listPlacement="above"
                rows={1}
                maxLength={MESSAGE_TEXT_MAX_LENGTH}
                value={value}
                candidates={members.mentionCandidates(conversation)}
                onValueChange={(next) => {
                  setValue(next);
                  keepDraft(conversation.id, next);
                  if (post.isError) post.reset();
                  if (next.text.trim() !== "") sendTyping();
                }}
                onKeyDown={keyDown}
                // The card draws the edge and the focus halo; the box grows with its text up to 160px,
                // but not with its placeholder, which a phone has no room for whole.
                className="max-h-40 min-h-11 resize-none border-0 bg-transparent px-1 py-2.5 shadow-none field-sizing-content placeholder:truncate focus:shadow-none"
              />
            </div>
            <IconButton
              type="submit"
              variant="primary"
              label={t("composer.send")}
              icon={<Icon name="send" size={16} />}
              disabled={!canSend}
              // Grey, not a faded black, until there is something to send.
              className="disabled:bg-secondary disabled:text-subtle-foreground disabled:opacity-100"
            />
          </div>
        </div>
        <p className="m-0 mx-1 hidden type-caption text-subtle-foreground lg:block">
          {t("composer.hint")}
        </p>
      </form>
      {/* Outside the form: a submit in the dialog would bubble to this one too. */}
      {makingPoll ? (
        <NewPollDialog
          conversationId={conversation.id}
          onClose={() => {
            setMakingPoll(false);
          }}
        />
      ) : null}
    </>
  );
}

/** "Replying to Anna" over the start of her message, with an X that cancels the reply. */
function ReplyBar({
  message,
  onCancel,
}: {
  readonly message: ChatMessage;
  readonly onCancel: () => void;
}) {
  const { t } = useTranslation("chat");
  const members = useChatMembers();
  const title = t("reply.replyingTo", { name: members.nameOf(message.authorId) });
  return (
    <div
      role="group"
      aria-label={title}
      className="flex items-start gap-2 border-0 border-b border-solid border-border p-2"
    >
      <MessageQuote author={title} className="min-w-0 flex-1">
        <MessageSummary message={summarised(message)} members={members} />
      </MessageQuote>
      <IconButton
        variant="ghost"
        label={t("reply.cancel")}
        icon={<Icon name="x" size={16} />}
        onClick={onCancel}
      />
    </div>
  );
}
