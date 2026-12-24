import { describe, expect, it } from "vitest";
import { checkedPoll, emptyDraft, emptyRow, rowAfter, type PollRow } from "./poll-draft.ts";

const row = (fields: Partial<PollRow>): PollRow => ({ ...emptyRow(), ...fields });

describe("a poll's draft", () => {
  it("leaves out empty rows and trims the rest", () => {
    const draft = emptyDraft();
    const rows = {
      ...draft.rows,
      text: [row({ text: " Pizza " }), row({}), row({ text: "Sushi" })],
    };
    expect(checkedPoll({ ...draft, question: " Dinner? ", rows })).toEqual({
      question: "Dinner?",
      poll: { kind: "text", several: false, options: ["Pizza", "Sushi"] },
    });
  });

  it("refuses an option written twice, whatever its case, and too few options", () => {
    const draft = { ...emptyDraft(), question: "Dinner?" };
    const again = row({ text: "pizza" });
    const rows = { ...draft.rows, text: [row({ text: "Pizza" }), again] };
    expect(checkedPoll({ ...draft, rows })).toEqual({
      errors: { question: false, tooFew: false, rows: new Map([[again.id, "twice"]]) },
    });
    expect(checkedPoll(draft)).toMatchObject({ errors: { tooFew: true } });
  });

  it("keeps a day without its time, or a time without its day, as an error", () => {
    const draft = { ...emptyDraft(), question: "When?", kind: "days-with-times" as const };
    const dayOnly = row({ date: "2027-02-21" });
    const timeOnly = row({ time: "18:00" });
    const whole = [
      row({ date: "2027-02-19", time: "19:00" }),
      row({ date: "2027-02-20", time: "19:00" }),
    ];
    const rows = { ...draft.rows, "days-with-times": [...whole, dayOnly, timeOnly] };
    expect(checkedPoll({ ...draft, rows })).toEqual({
      errors: {
        question: false,
        tooFew: false,
        rows: new Map([
          [dayOnly.id, "needsDayAndTime"],
          [timeOnly.id, "needsDayAndTime"],
        ]),
      },
    });
  });

  it("starts a new row on the day after the last one, at the same time", () => {
    expect(rowAfter(row({ date: "2027-02-28", time: "19:00" }))).toMatchObject({
      date: "2027-03-01",
      time: "19:00",
    });
  });
});
