import type { CalendarEvent } from "@nothomealone/contracts";
import {
  useAddCalendarComment,
  useCalendarEventComments,
  useCalendarParticipants,
  useDeleteCalendarComment,
} from "../../api/calendar.ts";
import { CommentsSection, type CommentCandidate } from "../../shell/comments/comments-section.tsx";
import { mayDeleteComment, type EventViewer } from "./event-rules.ts";

/**
 * The comments of the occurrence shown, oldest first: a changed occurrence's own, otherwise the
 * event's or series', which every occurrence not changed apart shares. A comment mentions the
 * members who may take part, the writer aside; a private event, which only its owner sees, offers
 * none. Profile birthdays have no event, so no comments: they open their member's page instead.
 */
export function EventComments({
  event,
  viewer,
}: {
  readonly event: CalendarEvent;
  readonly viewer: EventViewer;
}) {
  const occurrence = event.occurrence ?? undefined;
  const comments = useCalendarEventComments(event.id, occurrence);
  const participants = useCalendarParticipants();
  const addComment = useAddCalendarComment(event.id, occurrence);
  const deleteComment = useDeleteCalendarComment(event.id);

  const candidates: readonly CommentCandidate[] = event.private
    ? []
    : (participants.data?.participants ?? []).filter(
        (participant) => participant.memberId !== viewer.memberId,
      );

  return (
    <CommentsSection
      comments={comments}
      addComment={addComment}
      deleteComment={deleteComment}
      candidates={candidates}
      mayDelete={(comment) => mayDeleteComment(viewer, comment)}
    />
  );
}
