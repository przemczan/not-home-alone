import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Poll, type PollOption, type PollProps } from "./Poll.tsx";

const [ola, jan, ada, ben] = ["Ola", "Jan", "Ada", "Ben"].map((name) => ({ id: name, name }));
if (!ola || !jan || !ada || !ben) throw new Error("No voters");

const pizza: PollOption = {
  id: "pizza",
  label: "Pizza",
  accessibleLabel: "Pizza, 4 votes: You, Jan, Ada, Ben",
  voters: [ola, jan, ada, ben],
  chosen: true,
};
const sushi: PollOption = {
  id: "sushi",
  label: "Sushi",
  accessibleLabel: "Sushi, 1 vote: Jan",
  voters: [jan],
  chosen: false,
};

function renderPoll(props: Partial<PollProps> = {}) {
  render(
    <Poll
      question="Pizza or sushi?"
      status="Poll · several choices"
      options={[pizza, sushi]}
      voterCount={4}
      voted="4 voted"
      {...props}
    />,
  );
  return within(screen.getByRole("group", { name: "Pizza or sushi?" }));
}

/** The colour class and the width of each option's bar, which screen readers never meet. */
function bars() {
  return screen.getAllByRole("progressbar", { hidden: true }).map((bar) => {
    const fill = bar.querySelector("span");
    return [
      /bg-\S+/.exec(fill?.className ?? "")?.[0],
      fill?.style.getPropertyValue("--nha-progress"),
    ];
  });
}

describe("Poll", () => {
  it("makes each option a toggle, pressed and in the accent when the viewer chose it", async () => {
    const onToggle = vi.fn<(id: string) => void>();
    const poll = renderPoll({ onToggle });
    const [first, second] = poll.getAllByRole("button");
    expect(first).toBe(poll.getByRole("button", { name: pizza.accessibleLabel, pressed: true }));
    expect(second).toBe(poll.getByRole("button", { name: sushi.accessibleLabel, pressed: false }));
    expect(bars()).toEqual([
      ["bg-indicator", "100%"],
      ["bg-subtle-foreground", "25%"],
    ]);
    expect(first?.textContent).toBe("PizzaOJ+24");
    if (second === undefined) throw new Error("No second option");
    await userEvent.click(second);
    expect(onToggle.mock.calls).toEqual([["sushi"]]);
  });

  it("shows rows to read without onToggle, each saying its whole name and no progressbar", () => {
    const poll = renderPoll();
    expect(poll.queryByRole("button")).toBeNull();
    expect(poll.queryByRole("progressbar")).toBeNull();
    const [first] = poll.getAllByRole("listitem");
    // What is left once the hidden content is taken out is what a screen reader reads.
    first?.querySelector("[aria-hidden='true']")?.remove();
    expect(first?.textContent).toBe(pizza.accessibleLabel);
  });

  it("marks the winner of a closed poll, takes no votes and drops the viewer's accent", () => {
    const poll = renderPoll({
      closed: true,
      onToggle: () => undefined,
      options: [pizza, { ...sushi, winner: true }],
    });
    expect(poll.queryByRole("button")).toBeNull();
    expect(bars().map(([tone]) => tone)).toEqual(["bg-subtle-foreground", "bg-success"]);
    expect(poll.getByText("Sushi").classList).toContain("font-semibold");
    expect(poll.getByText("Pizza").classList).not.toContain("font-semibold");
  });

  it("opens the voters from the foot", async () => {
    const onShowVoters = vi.fn<() => void>();
    const poll = renderPoll({ onShowVoters, showVotersLabel: "Who voted: 4 voted" });
    await userEvent.click(poll.getByRole("button", { name: "Who voted: 4 voted" }));
    expect(onShowVoters).toHaveBeenCalledOnce();
  });
});
