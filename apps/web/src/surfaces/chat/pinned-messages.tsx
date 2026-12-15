import type { ChatConversation, ChatPin } from "@nothomealone/contracts";
import { Alert, Button, Drawer, Icon } from "@nothomealone/design-system";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { usePins, useUnpin } from "../../api/chat.ts";
import { MessageFilesSummary } from "./message-files.tsx";
import { MessageText } from "./message-text.tsx";
import type { ChatMembers } from "./use-chat-members.ts";

/**
 * The bar under the conversation's header while it has pins: the latest pin's author and text,
 * and "3 pinned", which opens the drawer of them, the latest pinned first, as the header's Pinned
 * messages does (`open`). Choosing one closes the drawer and brings its message into view.
 */
export function PinnedMessages({
  conversation,
  members,
  open,
  onOpenChange,
  onShowMessage,
}: {
  readonly conversation: ChatConversation;
  readonly members: ChatMembers;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onShowMessage: (messageId: string) => void;
}) {
  const { t } = useTranslation("chat");
  // The message chosen, shown once the drawer has closed: closing gives focus back to the button
  // that opened it, which would scroll the list back.
  const chosen = useRef<string | undefined>(undefined);
  const close = () => {
    onOpenChange(false);
  };

  useEffect(() => {
    const messageId = chosen.current;
    if (open || messageId === undefined) return;
    chosen.current = undefined;
    onShowMessage(messageId);
  }, [open, onShowMessage]);

  return (
    <>
      {conversation.pinnedCount > 0 ? (
        <div className="flex h-control-md flex-none items-center gap-2.5 border-0 border-b border-solid border-border bg-card pr-2 pl-4 md:pl-6">
          <Icon name="pin" size={16} className="flex-none text-indicator" />
          <LatestPin conversationId={conversation.id} members={members} />
          <Button
            variant="ghost"
            className="ml-auto flex-none text-muted-foreground"
            iconRight={<Icon name="chevron-right" size={16} />}
            onClick={() => {
              onOpenChange(true);
            }}
          >
            {t("pins.more", { count: conversation.pinnedCount })}
          </Button>
        </div>
      ) : null}
      <Drawer open={open} onClose={close} title={t("pins.title")} closeLabel={t("dialog.close")}>
        <PinList
          conversationId={conversation.id}
          members={members}
          onShowMessage={(messageId) => {
            chosen.current = messageId;
            close();
          }}
        />
      </Drawer>
    </>
  );
}

/** The latest pin, on one line: its author, then its text or its files. */
function LatestPin({
  conversationId,
  members,
}: {
  readonly conversationId: string;
  readonly members: ChatMembers;
}) {
  const pins = usePins(conversationId);
  const latest = pins.data?.pins[0]?.message;
  if (latest === undefined) return <span className="min-w-0 flex-1" />;
  return (
    <p className="m-0 min-w-0 flex-1 truncate type-body-sm text-muted-foreground">
      <strong className="font-semibold text-foreground">{members.nameOf(latest.authorId)}</strong>{" "}
      {latest.text === "" ? (
        <MessageFilesSummary
          fileCount={latest.files.length}
          firstFileName={latest.files[0]?.name ?? null}
        />
      ) : (
        <MessageText text={latest.text} members={members} />
      )}
    </p>
  );
}

/** The pins, each its author and its text, which go to its message, and Unpin where the member may. */
function PinList({
  conversationId,
  members,
  onShowMessage,
}: {
  readonly conversationId: string;
  readonly members: ChatMembers;
  readonly onShowMessage: (messageId: string) => void;
}) {
  const { t } = useTranslation("chat");
  const pins = usePins(conversationId);

  if (pins.isError) return <Alert tone="danger">{t("pins.loadFailed")}</Alert>;
  if (!pins.isSuccess) return null;
  if (pins.data.pins.length === 0) {
    return <p className="m-0 type-body-sm text-subtle-foreground">{t("pins.empty")}</p>;
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {pins.data.pins.map((pin) => (
        <li key={pin.message.id}>
          <PinItem
            conversationId={conversationId}
            pin={pin}
            members={members}
            onShowMessage={onShowMessage}
          />
        </li>
      ))}
    </ul>
  );
}

function PinItem({
  conversationId,
  pin,
  members,
  onShowMessage,
}: {
  readonly conversationId: string;
  readonly pin: ChatPin;
  readonly members: ChatMembers;
  readonly onShowMessage: (messageId: string) => void;
}) {
  const { t } = useTranslation("chat");
  const unpin = useUnpin(conversationId);
  const { message } = pin;
  const author = members.nameOf(message.authorId);

  return (
    <div className="flex items-start gap-2">
      <button
        type="button"
        className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 rounded-lg border border-solid border-border bg-card px-3 py-2 text-left text-foreground hover:bg-accent"
        onClick={() => {
          onShowMessage(message.id);
        }}
      >
        <span className="type-label text-muted-foreground">{author}</span>
        <span className="line-clamp-3 type-body break-words whitespace-pre-wrap wrap-anywhere">
          {message.text === "" ? (
            <MessageFilesSummary
              fileCount={message.files.length}
              firstFileName={message.files[0]?.name ?? null}
            />
          ) : (
            <MessageText text={message.text} members={members} />
          )}
        </span>
      </button>
      {message.can.pin ? (
        <Button
          variant="ghost"
          iconLeft={<Icon name="pin-off" size={14} />}
          loading={unpin.isPending}
          onClick={() => {
            unpin.mutate(message.id);
          }}
        >
          {t("pins.unpin")}
        </Button>
      ) : null}
    </div>
  );
}
