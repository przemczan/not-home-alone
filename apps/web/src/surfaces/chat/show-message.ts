import { useEffect, useState } from "react";

/** How long a message brought into view stays highlighted. */
export const HIGHLIGHT_MS = 2000;

/** The id of a message's element in the conversation, which a quote or a pin scrolls to. */
export function messageElementId(messageId: string): string {
  return `chat-message-${messageId}`;
}

export interface ShowMessage {
  /** The message highlighted now, if any. */
  readonly highlighted: string | undefined;
  /** Scrolls to the message and highlights it briefly; one not loaded leaves the page as it is. */
  readonly show: (messageId: string) => void;
}

/** Brings a message into view from its quote or its pin. */
export function useShowMessage(): ShowMessage {
  const [highlighted, setHighlighted] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (highlighted === undefined) return undefined;
    const timer = setTimeout(() => {
      setHighlighted(undefined);
    }, HIGHLIGHT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [highlighted]);

  return {
    highlighted,
    show: (messageId) => {
      const element = document.getElementById(messageElementId(messageId));
      if (element === null) return;
      element.scrollIntoView({ block: "center" });
      setHighlighted(messageId);
    },
  };
}
