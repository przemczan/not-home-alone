import { expect, it } from "vitest";
import { emptyDraft, rebaseDraft } from "./document-draft.ts";

it("keeps what the member changed over a newer save, and takes the rest from it", () => {
  const started = { ...emptyDraft, title: "Car inspection", expiresOn: "2027-01-03" };
  const mine = { ...started, note: "Bring cash." };
  const saved = { ...started, note: "Booked for Monday.", expiresOn: "2028-01-02" };
  expect(rebaseDraft(mine, started, saved)).toEqual({ ...saved, note: "Bring cash." });
});
