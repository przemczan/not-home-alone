import { fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CalendarView, slotOf, type CalendarViewProps } from "./CalendarView.tsx";
import type { CalendarViewEvent, CalendarViewLabels } from "./types.ts";

const labels: CalendarViewLabels = {
  allDay: "All day",
  more: (count) => `+${count} more`,
  noEvents: "Nothing planned",
  private: "Private",
  close: "Close",
  timed: "Timed",
  week: "Week",
  events: "Events",
};

const events: CalendarViewEvent[] = [
  {
    id: "dentist",
    title: "Dentist",
    start: "2026-12-14T09:00",
    end: "2026-12-14T10:00",
    allDay: false,
    colour: "teal",
    dots: ["teal"],
    private: true,
  },
  {
    id: "trip",
    title: "Trip",
    start: "2026-12-15",
    end: "2026-12-17",
    allDay: true,
    colour: null,
    dots: ["red", "blue"],
    private: false,
  },
];

/** Monday 14 December 2026, 10:30. */
function renderCalendar(props: Partial<CalendarViewProps> = {}) {
  const onRangeChange = vi.fn<CalendarViewProps["onRangeChange"]>();
  const onEventOpen = vi.fn<CalendarViewProps["onEventOpen"]>();
  const view = render(
    <CalendarView
      view="month"
      date="2026-12-14"
      now="2026-12-14T10:30"
      locale="en"
      labels={labels}
      events={events}
      onRangeChange={onRangeChange}
      onEventOpen={onEventOpen}
      {...props}
    />,
  );
  return { ...view, onRangeChange, onEventOpen };
}

/**
 * An event (its first segment) by its title. FullCalendar keeps the day grid's events hidden until
 * it has measured them, which jsdom never does, so they have no accessible name there.
 */
function eventNamed(title: string): HTMLElement {
  const event = screen.getAllByText(title)[0]?.closest<HTMLElement>("[role=button]");
  if (event === null || event === undefined) throw new Error(`No event ${title}`);
  return event;
}

function cellOf(container: HTMLElement, date: string): HTMLElement {
  const cell = container.querySelector<HTMLElement>(`[role=cell][data-date="${date}"]`);
  if (cell === null) throw new Error(`No cell for ${date}`);
  return cell;
}

describe("CalendarView", () => {
  // The day view shows Monday only; the trip starts on Tuesday.
  it.each([
    ["month", ["Dentist", "Trip"]],
    ["week", ["Dentist", "Trip"]],
    ["day", ["Dentist"]],
    ["list", ["Dentist", "Trip"]],
  ] as const)("draws the events in the %s view", (view, titles) => {
    renderCalendar({ view });
    for (const title of titles) expect(eventNamed(title)).toBeTruthy();
    expect(screen.queryAllByText("Trip").length > 0).toBe(titles.length === 2);
  });

  it("tints an event in its member's colour, and one without a colour in the neutral tone", () => {
    renderCalendar({ view: "list" });
    expect(eventNamed("Dentist").className).toContain(
      "bg-member-teal-subtle text-member-teal-foreground border-member-teal",
    );
    expect(eventNamed("Dentist").className).toContain("border-s-4");
    expect(eventNamed("Trip").className).toContain("bg-neutral-subtle text-neutral-foreground");
  });

  it("names an event by its title first, with the time and a lock on a private one", () => {
    renderCalendar({ view: "list" });
    const dentist = screen.getByRole("button", { name: /^Dentist 9:00/ });
    expect(dentist.tabIndex).toBe(0);
    expect(within(dentist).getByRole("img", { name: "Private" })).toBeTruthy();
    expect(dentist.textContent).toContain("9:00");
    expect(within(eventNamed("Trip")).queryByRole("img", { name: "Private" })).toBeNull();
  });

  it("marks today in the accent: the month's day number and the week's column header", () => {
    const { container, unmount } = renderCalendar();
    const today = cellOf(container, "2026-12-14");
    expect(today.getAttribute("aria-current")).toBe("date");
    expect(within(today).getByText("14").className).toContain("bg-indicator");
    expect(within(cellOf(container, "2026-12-15")).getByText("15").className).not.toContain(
      "bg-indicator",
    );
    unmount();

    renderCalendar({ view: "week" });
    const header = screen.getByRole("columnheader", { name: /December 14, 2026/ });
    expect(within(header).getByText("14").className).toContain("bg-indicator");
  });

  it("reports the month's visible days from Monday to Sunday, both included", () => {
    const { onRangeChange, rerender } = renderCalendar();
    expect(onRangeChange).toHaveBeenLastCalledWith({ from: "2026-11-30", to: "2027-01-03" });

    rerender(
      <CalendarView
        view="week"
        date="2027-01-06"
        now="2026-12-14T10:30"
        locale="en"
        labels={labels}
        events={events}
        onRangeChange={onRangeChange}
        onEventOpen={() => undefined}
      />,
    );
    expect(onRangeChange).toHaveBeenLastCalledWith({ from: "2027-01-04", to: "2027-01-10" });
  });

  it("opens an event on a click, Enter or Space", async () => {
    const user = userEvent.setup();
    const { onEventOpen } = renderCalendar({ view: "list" });
    await user.click(eventNamed("Dentist"));
    expect(onEventOpen).toHaveBeenLastCalledWith("dentist");

    eventNamed("Trip").focus();
    await user.keyboard("{Enter}");
    expect(onEventOpen).toHaveBeenLastCalledWith("trip");
    eventNamed("Dentist").focus();
    await user.keyboard(" ");
    expect(onEventOpen).toHaveBeenLastCalledWith("dentist");
    expect(onEventOpen).toHaveBeenCalledTimes(3);
  });

  it("shows the list view's empty text", () => {
    renderCalendar({ view: "list", events: [] });
    expect(screen.getByText("Nothing planned")).toBeTruthy();
  });

  it("formats dates in the given locale", () => {
    renderCalendar({ locale: "pl" });
    expect(screen.getByRole("table", { name: /grudzie/i })).toBeTruthy();
  });

  describe("compact month", () => {
    it("draws a dot per member colour on each day an event covers, instead of event bars", () => {
      const { container } = renderCalendar({
        compact: true,
        events: [
          ...events,
          {
            id: "party",
            title: "Party",
            start: "2026-12-16T18:00",
            end: "2026-12-16T22:00",
            allDay: false,
            colour: "pink",
            dots: ["blue", "pink", "green", "yellow", "violet"],
            private: false,
          },
        ],
      });
      const dotsOf = (date: string) =>
        Array.from(cellOf(container, date).querySelectorAll("[data-dot]")).map((dot) =>
          dot.getAttribute("data-dot"),
        );
      expect(dotsOf("2026-12-14")).toEqual(["teal"]);
      expect(dotsOf("2026-12-15")).toEqual(["red", "blue"]);
      // Deduplicated and capped at four.
      expect(dotsOf("2026-12-16")).toEqual(["red", "blue", "pink", "green"]);
      // The trip's end is exclusive.
      expect(dotsOf("2026-12-17")).toEqual([]);
      expect(cellOf(container, "2026-12-15").querySelector("[data-dot]")?.className).toContain(
        "bg-member-red",
      );
      expect(screen.queryByRole("button", { name: /^Dentist/, hidden: true })).toBeNull();
    });

    it("picks a day with a tap or Enter, and marks the picked one", async () => {
      const user = userEvent.setup();
      const onDayPick = vi.fn<(date: string) => void>();
      renderCalendar({ compact: true, pickedDate: "2026-12-15", onDayPick });
      const picked = screen.getByRole("link", { name: "December 15, 2026" });
      expect(picked.getAttribute("aria-current")).toBe("true");
      expect(picked.className).toContain("bg-row-selected");
      expect(picked.className).toContain("min-h-row");
      const other = screen.getByRole("link", { name: "December 18, 2026" });
      expect(other.getAttribute("aria-current")).toBeNull();

      await user.click(other);
      expect(onDayPick).toHaveBeenLastCalledWith("2026-12-18");
      screen.getByRole("link", { name: "December 1, 2026" }).focus();
      await user.keyboard("{Enter}");
      expect(onDayPick).toHaveBeenLastCalledWith("2026-12-01");
    });
  });

  describe("picking a slot", () => {
    it("is off without onSlotPick: no day is a link", () => {
      renderCalendar();
      expect(screen.queryAllByRole("link")).toEqual([]);
    });

    it("picks a month day as an all-day start, with a tap or the keyboard", async () => {
      const user = userEvent.setup();
      const onSlotPick = vi.fn<(start: string, allDay: boolean) => void>();
      renderCalendar({ onSlotPick });
      const day = screen.getByRole("link", { name: "December 18, 2026" });
      expect(day.className).toContain("hit-area");
      await user.click(day);
      expect(onSlotPick).toHaveBeenCalledExactlyOnceWith("2026-12-18", true);
      day.focus();
      fireEvent.keyDown(day, { key: " " });
      expect(onSlotPick).toHaveBeenCalledTimes(2);
    });

    it("gives a time slot as a wall-clock minute and a day as a date", () => {
      expect(slotOf(new Date("2026-12-14T07:00:00Z"), false)).toBe("2026-12-14T07:00");
      expect(slotOf(new Date("2026-12-14T00:00:00Z"), true)).toBe("2026-12-14");
    });
  });
});
