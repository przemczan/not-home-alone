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
  outside: "Outside calendar",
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

/** The calendar's own box, which the hovered slot is placed in. */
function rootOf(container: HTMLElement): HTMLElement {
  const root = container.querySelector<HTMLElement>("[data-nha-calendar]");
  if (root === null) throw new Error("No calendar");
  return root;
}

/** A fixed box, for jsdom, which lays nothing out. */
function rect(x: number, y: number, width: number, height: number): () => DOMRect {
  return () => new DOMRect(x, y, width, height);
}

/** Lays out the time grid: every hour row 44px from the top, every day lane 100px wide. */
function layOut(container: HTMLElement) {
  for (const row of container.querySelectorAll<HTMLElement>("[data-time]")) {
    const hour = Number(row.getAttribute("data-time")?.slice(0, 2));
    row.getBoundingClientRect = rect(64, hour * 44, 700, 44);
  }
  container.querySelectorAll<HTMLElement>("[data-nha-day-lane]").forEach((lane, index) => {
    lane.getBoundingClientRect = rect(64 + index * 100, 0, 100, 24 * 44);
  });
  rootOf(container).getBoundingClientRect = rect(0, 0, 764, 24 * 44);
}

function laneOf(container: HTMLElement, date: string): HTMLElement {
  const lane = container.querySelector<HTMLElement>(`[data-nha-day-lane="${date}"]`);
  if (lane === null) throw new Error(`No day lane for ${date}`);
  return lane;
}

const outsideEvent: CalendarViewEvent = {
  id: "outside:1",
  title: "Class photo",
  start: "2026-12-14T09:00",
  end: "2026-12-14T10:00",
  allDay: false,
  colour: null,
  dots: [],
  private: false,
  outsideCalendar: "School",
};

describe("CalendarView", () => {
  it.each(["month", "week", "day", "list"] as const)(
    "names an outside event's calendar in the %s",
    (view) => {
      renderCalendar({ view, events: [outsideEvent] });
      const text = eventNamed("Class photo").textContent;
      expect(text).toContain("Outside calendar School");
      expect(text).toMatch(/^Class photo.*9:00/);
    },
  );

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
    const dentist = eventNamed("Dentist");
    expect(dentist.className).toContain(
      "bg-(--nha-member-tint) text-(--nha-member-text) border-(--nha-member-strong)",
    );
    expect(dentist.className).toContain("border-s-4");
    expect(dentist.style.getPropertyValue("--nha-member-tint")).toBe(
      "var(--nha-member-teal-subtle)",
    );
    expect(eventNamed("Trip").className).toContain("bg-neutral-subtle text-neutral-foreground");
    expect(eventNamed("Trip").style.getPropertyValue("--nha-member-tint")).toBe("");
  });

  it("draws an event in a custom colour, and follows a change of it", () => {
    const { rerender, onRangeChange, onEventOpen } = renderCalendar({
      view: "list",
      events: [{ ...events[0]!, colour: "#3a7bd5" }],
    });
    expect(eventNamed("Dentist").style.getPropertyValue("--nha-member-strong")).toBe("#3a7bd5");
    expect(eventNamed("Dentist").style.getPropertyValue("--nha-member-tint")).toBe(
      "color-mix(in srgb, #3a7bd5 var(--nha-member-custom-tint-amount), var(--nha-card))",
    );
    rerender(
      <CalendarView
        view="list"
        date="2026-12-14"
        now="2026-12-14T10:30"
        locale="en"
        labels={labels}
        events={[{ ...events[0]!, colour: "#0f0f0f" }]}
        onRangeChange={onRangeChange}
        onEventOpen={onEventOpen}
      />,
    );
    expect(eventNamed("Dentist").style.getPropertyValue("--nha-member-strong")).toBe("#0f0f0f");
  });

  it("names an event by its title first, with the time and a lock on a private one", () => {
    renderCalendar({ view: "list" });
    const dentist = screen.getByRole("button", { name: /^Dentist 9:00/ });
    expect(dentist.tabIndex).toBe(0);
    expect(within(dentist).getByRole("img", { name: "Private" })).toBeTruthy();
    expect(dentist.textContent).toContain("9:00");
    expect(within(eventNamed("Trip")).queryByRole("img", { name: "Private" })).toBeNull();
  });

  it("marks today in a brand circle: the month's day number and the week's column header", () => {
    const { container, unmount } = renderCalendar();
    const today = cellOf(container, "2026-12-14");
    expect(today.getAttribute("aria-current")).toBe("date");
    expect(within(today).getByText("14").className).toContain("bg-brand");
    expect(within(cellOf(container, "2026-12-15")).getByText("15").className).not.toContain(
      "bg-brand",
    );
    unmount();

    renderCalendar({ view: "week" });
    const header = screen.getByRole("columnheader", { name: /December 14, 2026/ });
    expect(within(header).getByText("14").className).toContain("bg-brand");
  });

  it("draws no frame of its own: the screen's card is the frame", () => {
    renderCalendar();
    const table = screen.getByRole("table", { name: /December 2026/ });
    expect(table.className).not.toMatch(/\bborder\b|\brounded-lg\b|\bbg-card\b/);
  });

  it("tints the days of the months around", () => {
    const { container } = renderCalendar();
    expect(cellOf(container, "2026-11-30").className).toContain("bg-muted/50");
    expect(cellOf(container, "2026-12-01").className).not.toContain("bg-muted/50");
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
    it("draws a hollow square for an outside calendar's event", () => {
      const { container } = renderCalendar({
        compact: true,
        events: [{ ...outsideEvent, colour: "teal" }, ...events],
      });
      const cell = cellOf(container, "2026-12-14");
      expect(cell.querySelectorAll('[data-square="teal"]')).toHaveLength(1);
      expect(cell.querySelectorAll('[data-dot="teal"]')).toHaveLength(1);
    });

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
      const dot = cellOf(container, "2026-12-15").querySelector<HTMLElement>("[data-dot]");
      expect(dot?.className).toContain("bg-(--nha-member-strong)");
      expect(dot?.style.getPropertyValue("--nha-member-strong")).toBe("var(--nha-member-red)");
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

    it("shows a month day's affordance only with onSlotPick: hover fill, pointer, + and ring", () => {
      const { container, unmount } = renderCalendar({ onSlotPick: () => undefined });
      const day = cellOf(container, "2026-12-18");
      for (const name of [
        "hover:bg-accent",
        "hover:cursor-pointer",
        "active:bg-accent-pressed",
        "has-[[role=link]:focus-visible]:inset-ring-2",
        "has-[[role=link]:focus-visible]:inset-ring-ring",
      ]) {
        expect(day.classList).toContain(name);
      }
      const add = day.querySelector("[data-day-add]");
      expect(add?.getAttribute("aria-hidden")).toBe("true");
      // Hidden at rest, shown on the day's hover and the link's focus.
      expect(add?.classList).toContain("opacity-0");
      expect(add?.classList).toContain("group-hover/day:opacity-100");
      expect(add?.classList).toContain("in-focus-visible:opacity-100");
      // The "+" is inside the day's link, before the number.
      const link = within(day).getByRole("link");
      expect(link.firstElementChild).toBe(add);
      unmount();

      const { container: plain } = renderCalendar();
      const plainDay = cellOf(plain, "2026-12-18");
      expect(plainDay.className).not.toMatch(/hover:|cursor-pointer|inset-ring|accent-pressed/);
      expect(plain.querySelector("[data-day-add]")).toBeNull();
    });

    it("keeps the compact month free of the +", () => {
      const { container } = renderCalendar({ compact: true, onSlotPick: () => undefined });
      expect(container.querySelector("[data-day-add]")).toBeNull();
      expect(cellOf(container, "2026-12-18").className).not.toContain("hover:bg-accent");
    });

    it("names a month day's link with newEventOn when given", () => {
      renderCalendar({
        onSlotPick: () => undefined,
        labels: { ...labels, newEventOn: (date) => `New event on ${date}` },
      });
      expect(screen.getByRole("link", { name: "New event on December 18, 2026" })).toBeTruthy();
    });

    it("makes every month day reachable by keyboard and picks it with Enter", async () => {
      const user = userEvent.setup();
      const onSlotPick = vi.fn<(start: string, allDay: boolean) => void>();
      renderCalendar({ onSlotPick });
      // Monday 30 November to Sunday 3 January.
      expect(screen.getAllByRole("link")).toHaveLength(35);
      const day = screen.getByRole("link", { name: "December 22, 2026" });
      expect(day.tabIndex).toBe(0);
      day.focus();
      await user.keyboard("{Enter}");
      expect(onSlotPick).toHaveBeenCalledExactlyOnceWith("2026-12-22", true);
    });

    describe("the hovered slot of the time grids", () => {
      it("fills the hour under a mouse, snapped to the slot, with + and its time", () => {
        const { container } = renderCalendar({ view: "week", onSlotPick: () => undefined });
        layOut(container);
        fireEvent.pointerMove(laneOf(container, "2026-12-16"), {
          pointerType: "mouse",
          clientY: 17 * 44 + 30,
        });
        const slot = container.querySelector<HTMLElement>("[data-hovered-slot]");
        expect(slot?.getAttribute("data-hovered-slot")).toBe("2026-12-16T17:00");
        expect(slot?.getAttribute("aria-hidden")).toBe("true");
        expect(slot?.classList).toContain("bg-accent");
        // Written as FullCalendar writes the slot's own label.
        expect(slot?.textContent).toBe("5:00PM");
        expect(container.querySelector('[data-time="17:00:00"]')?.textContent).toBe("5:00PM");
        expect(slot?.querySelector("svg")).toBeTruthy();
        expect(slot?.style.getPropertyValue("--nha-slot-x")).toBe("264px");
        expect(slot?.style.getPropertyValue("--nha-slot-y")).toBe(`${17 * 44}px`);
        expect(slot?.style.getPropertyValue("--nha-slot-w")).toBe("100px");
        expect(slot?.style.getPropertyValue("--nha-slot-h")).toBe("44px");

        fireEvent.pointerLeave(rootOf(container));
        expect(container.querySelector("[data-hovered-slot]")).toBeNull();
      });

      it("writes the time in the screen's language", () => {
        const { container } = renderCalendar({
          view: "day",
          locale: "pl",
          onSlotPick: () => undefined,
        });
        layOut(container);
        fireEvent.pointerMove(laneOf(container, "2026-12-14"), {
          pointerType: "mouse",
          clientY: 17 * 44 + 1,
        });
        expect(container.querySelector("[data-hovered-slot]")?.textContent).toBe("17:00");
      });

      it("is not drawn for a touch, over an event, or without onSlotPick", () => {
        const { container, unmount } = renderCalendar({
          view: "week",
          onSlotPick: () => undefined,
        });
        layOut(container);
        fireEvent.pointerMove(laneOf(container, "2026-12-16"), {
          pointerType: "touch",
          clientY: 17 * 44,
        });
        expect(container.querySelector("[data-hovered-slot]")).toBeNull();
        fireEvent.pointerMove(eventNamed("Dentist"), { pointerType: "mouse", clientY: 9 * 44 });
        expect(container.querySelector("[data-hovered-slot]")).toBeNull();
        expect(laneOf(container, "2026-12-16").className).toContain("hover:cursor-pointer");
        unmount();

        const { container: plain } = renderCalendar({ view: "week" });
        layOut(plain);
        fireEvent.pointerMove(laneOf(plain, "2026-12-16"), {
          pointerType: "mouse",
          clientY: 17 * 44,
        });
        expect(plain.querySelector("[data-hovered-slot]")).toBeNull();
        expect(laneOf(plain, "2026-12-16").className).not.toContain("cursor-pointer");
      });
    });

    it("gives a time slot as a wall-clock minute and a day as a date", () => {
      expect(slotOf(new Date("2026-12-14T07:00:00Z"), false)).toBe("2026-12-14T07:00");
      expect(slotOf(new Date("2026-12-14T00:00:00Z"), true)).toBe("2026-12-14");
    });
  });
});
