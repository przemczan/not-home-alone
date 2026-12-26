import { expect, it } from "vitest";
import { LOCATION_MEMBER_LIST_MAX, locationSharingSchema } from "./routes.ts";

it("answers the sharing settings of a family larger than a list the caller may send", () => {
  const membersWithAccess = Array.from({ length: LOCATION_MEMBER_LIST_MAX + 1 }, () =>
    crypto.randomUUID(),
  );
  const answered = locationSharingSchema.safeParse({
    shareWith: [],
    pausedUntil: null,
    stopped: false,
    temporaryShares: [],
    checkInRecipients: [],
    noticeShown: true,
    historyDays: 7,
    membersWithAccess,
  });
  expect(answered.error).toBeUndefined();
});
