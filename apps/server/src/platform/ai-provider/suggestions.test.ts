import { suggestionKinds } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { suggestionsOf, type SuggestionContext } from "./suggestions.ts";

const anna = { memberId: "5b0f7a52-3c1e-4d0a-9a57-0c8a5d1f0001", displayName: "Anna" };
const lukasz = { memberId: "5b0f7a52-3c1e-4d0a-9a57-0c8a5d1f0002", displayName: "Łukasz" };
const tomek = { memberId: "5b0f7a52-3c1e-4d0a-9a57-0c8a5d1f0003", displayName: "Tomek" };
const otherTomek = { memberId: "5b0f7a52-3c1e-4d0a-9a57-0c8a5d1f0004", displayName: "tomek" };

const context: SuggestionContext = {
  kinds: suggestionKinds,
  memberId: anna.memberId,
  memberTimeZone: "Europe/Warsaw",
  familyTimeZone: "Europe/Warsaw",
  eventMembers: [anna, lukasz],
  taskMembers: [anna, lukasz],
};

const unsaid = {
  date: "",
  time: "",
  endDate: "",
  endTime: "",
  place: "",
  quantity: 0,
  unit: "none",
  people: [],
};
const event = { ...unsaid, kind: "event", title: "Dentist", date: "2026-03-06", time: "17:00" };
const task = { ...unsaid, kind: "task", title: "Take the bins out" };
const milk = { ...unsaid, kind: "shopping-item", title: "milk" };

const suggest = (entries: readonly unknown[], changed: Partial<SuggestionContext> = {}) =>
  suggestionsOf({ suggestions: entries }, { ...context, ...changed });

describe("suggestionsOf", () => {
  it("reads an event, a shopping item and a task, in the member's time zone", () => {
    const suggestions = suggest([
      { ...event, place: "Main St 1", people: ["me"] },
      { ...milk, quantity: 1.5, unit: "l" },
      { ...task, date: "2026-03-02", time: "9:00", people: ["lukasz"] },
    ]);
    expect(suggestions).toEqual([
      {
        kind: "event",
        title: "Dentist",
        place: "Main St 1",
        allDay: false,
        start: "2026-03-06T17:00",
        end: "2026-03-06T18:00",
        timeZone: "Europe/Warsaw",
        people: [{ name: "Anna", memberId: anna.memberId }],
      },
      { kind: "shopping-item", name: "milk", quantity: 1.5, unit: "l" },
      {
        kind: "task",
        title: "Take the bins out",
        dueDate: "2026-03-02",
        dueTime: "09:00",
        person: { name: "Łukasz", memberId: lukasz.memberId },
      },
    ]);
  });

  it.each([
    ["an hour long by default, over midnight", { time: "23:30" }, "2026-03-07T00:30"],
    ["until the time said", { endTime: "19:15" }, "2026-03-06T19:15"],
    ["until the next day's time", { time: "22:00", endTime: "02:00" }, "2026-03-07T02:00"],
    [
      "until the next day's time, the start's day given again",
      { time: "22:00", endDate: "2026-03-06", endTime: "02:00" },
      "2026-03-07T02:00",
    ],
    [
      "an hour long when it would end before it starts",
      { endDate: "2026-03-01" },
      "2026-03-06T18:00",
    ],
    ["all day without a time", { time: "", endDate: "2026-03-08" }, "2026-03-08"],
  ])("makes an event %s", (_what, times, end) => {
    expect(suggest([{ ...event, ...times }])).toMatchObject([{ end }]);
  });

  it("turns a task's due time into the family's time zone, the day with it", () => {
    const due = { ...task, date: "2026-03-02", time: "01:30" };
    expect(suggest([due], { familyTimeZone: "America/New_York" })).toMatchObject([
      { dueDate: "2026-03-01", dueTime: "19:30" },
    ]);
  });

  it("leaves a name for the member to pick when nobody or more than one has it", () => {
    const members = { taskMembers: [anna, tomek, otherTomek] };
    const people = (name: string) => suggest([{ ...task, people: [name] }], members);
    expect(people("Tomek")).toMatchObject([{ person: { name: "Tomek", memberId: null } }]);
    expect(people("Babcia")).toMatchObject([{ person: { name: "Babcia", memberId: null } }]);
  });

  it("knows a member by their first name alone, unless two share it", () => {
    const kasia = { memberId: anna.memberId, displayName: "Kasia Nowak" };
    const otherKasia = { memberId: tomek.memberId, displayName: "Kasia Lis" };
    const personAmong = (taskMembers: readonly (typeof kasia)[]) =>
      suggestionsOf(
        { suggestions: [{ kind: "task", title: "Bins", people: ["kasia"] }] },
        { ...context, taskMembers },
      );
    expect(personAmong([kasia, lukasz])).toMatchObject([
      { person: { name: "Kasia Nowak", memberId: kasia.memberId } },
    ]);
    expect(personAmong([kasia, otherKasia])).toMatchObject([
      { person: { name: "kasia", memberId: null } },
    ]);
  });

  it("leaves out fields that don't hold and drops what can't be added without them", () => {
    const suggestions = suggest([
      { ...event, date: "2026-02-30" },
      { ...milk, title: " " },
      "not an entry",
      { kind: "note", title: "Something else" },
      { ...task, date: "tomorrow", time: "25:00", people: "Anna", run: "rm -rf" },
      { ...milk, quantity: -2, unit: "barrel" },
    ]);
    expect(suggestions).toEqual([
      { kind: "task", title: "Take the bins out", dueDate: null, dueTime: null, person: null },
      { kind: "shopping-item", name: "milk", quantity: null, unit: null },
    ]);
  });

  it("drops what ends or is due past the last day the API takes", () => {
    const last = { date: "9999-12-31", time: "23:30" };
    const changed = { memberTimeZone: "America/New_York" };
    expect(suggest([{ ...event, ...last }, { ...task, ...last }, milk], changed)).toMatchObject([
      { kind: "shopping-item" },
    ]);
  });

  it("answers at most 10", () => {
    expect(suggest(Array.from({ length: 12 }, () => milk))).toHaveLength(10);
  });

  it("tells an answer with nothing to add from one that can't be used", () => {
    expect(suggest([])).toEqual([]);
    expect(suggest([event], { kinds: ["task"] })).toEqual([]);
    expect(suggest([{ ...event, date: "" }])).toBeNull();
    expect(suggestionsOf(undefined, context)).toBeNull();
    expect(suggestionsOf({ suggestions: "none" }, context)).toBeNull();
  });
});
