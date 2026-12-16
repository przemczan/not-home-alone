import type { ChatMessage, ResolvedLink } from "@nothomealone/contracts";
import { useModuleLinkLabel } from "../../shell/module-link.tsx";
import { MessageFilesSummary } from "./message-files.tsx";
import { MessageText } from "./message-text.tsx";
import type { ChatMembers } from "./use-chat-members.ts";

/** What a message's summary is made of: a message and the quote of one it replies to alike. */
export interface SummarisedMessage {
  readonly text: string;
  readonly link: ResolvedLink | null;
  readonly fileCount: number;
  readonly firstFileName: string | null;
}

/** A message as its summary reads it. */
export function summarised(message: ChatMessage): SummarisedMessage {
  return {
    text: message.text,
    link: message.link,
    fileCount: message.files.length,
    firstFileName: message.files[0]?.name ?? null,
  };
}

/**
 * A message in one line, for a quote, a pin or an action sheet: its text, otherwise its link's
 * label, otherwise its files. Always plain text, as it sits in a button: the link is never a link.
 */
export function MessageSummary({
  message,
  members,
  tone = "default",
}: {
  readonly message: SummarisedMessage;
  readonly members: ChatMembers;
  readonly tone?: "default" | "on-accent";
}) {
  if (message.text !== "") return <MessageText text={message.text} members={members} tone={tone} />;
  if (message.link !== null) return <LinkLabel link={message.link} />;
  return (
    <MessageFilesSummary fileCount={message.fileCount} firstFileName={message.firstFileName} />
  );
}

function LinkLabel({ link }: { readonly link: ResolvedLink }) {
  return <span className="truncate">{useModuleLinkLabel(link)}</span>;
}
