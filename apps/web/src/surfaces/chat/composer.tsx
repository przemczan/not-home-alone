import { MESSAGE_TEXT_MAX_LENGTH, problemTypes } from "@nothomealone/contracts";
import { Alert, Icon, IconButton, Textarea } from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { conversationQueryKey, usePostMessage } from "../../api/chat.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";

/**
 * The box a member writes a message in: Enter sends it, Shift+Enter starts a new line. A post
 * refused as closed refetches the conversation, whose screen then says why it takes none.
 */
export function Composer({ conversationId }: { readonly conversationId: string }) {
  const { t } = useTranslation("chat");
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const post = usePostMessage(conversationId);
  const empty = text.trim() === "";

  function send() {
    if (empty || post.isPending) return;
    post.mutate(text.trim(), {
      onSuccess: () => {
        setText("");
      },
      onError: (error) => {
        if (problemTypeOf(error) === problemTypes.conversationClosed) {
          void queryClient.invalidateQueries({ queryKey: conversationQueryKey(conversationId) });
        }
      },
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send();
  }

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // An Enter that ends an IME composition picks the word, never sends.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      {post.isError ? (
        <Alert tone="danger">
          {problemTypeOf(post.error) === problemTypes.conversationClosed
            ? t("composer.closedNow")
            : t(commonErrorKey(post.error), { ns: "common" })}
        </Alert>
      ) : null}
      <div className="flex items-end gap-2">
        <Textarea
          aria-label={t("composer.label")}
          placeholder={t("composer.placeholder")}
          rows={2}
          maxLength={MESSAGE_TEXT_MAX_LENGTH}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            post.reset();
          }}
          onKeyDown={keyDown}
          className="min-w-0 flex-1"
        />
        <IconButton
          type="submit"
          variant="primary"
          label={t("composer.send")}
          icon={<Icon name="send" size={16} />}
          disabled={empty || post.isPending}
        />
      </div>
    </form>
  );
}
