import type { ItemMadeThrough, TextWriter } from "../../../platform/modules/index.ts";

/** Who wrote an event's texts, as an assistant is told: its owner, or the connection that made it. */
export function writerOf(
  { ownerId }: { readonly ownerId: string },
  madeThrough: ItemMadeThrough | undefined,
): TextWriter {
  return { kind: "member", memberId: ownerId, madeThrough };
}
