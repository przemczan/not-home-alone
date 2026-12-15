import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Radio, RadioGroup, type RadioGroupOption } from "./Radio.tsx";

const options: RadioGroupOption[] = [
  { value: "email", label: "Email", description: "Default" },
  { value: "sms", label: "SMS" },
  { value: "push", label: "Push" },
];

const isChecked = (name: string): boolean =>
  screen.getByRole("radio", { name }).getAttribute("aria-checked") === "true";

function Controlled({ onChange }: { onChange?: (value: string) => void }) {
  const [value, setValue] = useState("email");
  return (
    <RadioGroup
      label="Notify by"
      options={options}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

describe("Radio", () => {
  it("renders a radio named by its label, described by its description", () => {
    render(<Radio name="channel" value="email" label="Email" description="Default" />);
    const radio = screen.getByLabelText("Email");
    expect(radio).toBe(screen.getByRole("radio", { name: "Email" }));
    expect(radio.getAttribute("aria-describedby")).toBe(screen.getByText("Default").id);
    expect(radio.classList).toContain("border-input");
    expect(radio.classList).toContain("data-[state=checked]:border-indicator");
  });

  it("calls onChange with true when selected", async () => {
    const onChange = vi.fn<(checked: boolean) => void>();
    render(<Radio label="Email" checked={false} onChange={onChange} />);
    await userEvent.click(screen.getByText("Email"));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("is disabled", () => {
    render(<Radio label="Email" disabled />);
    expect(screen.getByRole<HTMLButtonElement>("radio", { name: "Email" }).disabled).toBe(true);
  });
});

describe("RadioGroup", () => {
  it("is a radiogroup named by its label", () => {
    render(<Controlled />);
    const group = screen.getByRole("radiogroup", { name: "Notify by" });
    const radios = screen.getAllByRole("radio");
    expect(group.contains(radios[0] ?? null)).toBe(true);
    expect(isChecked("Email")).toBe(true);
  });

  it("submits the chosen value under its name inside a form", () => {
    const { container } = render(
      <form>
        <RadioGroup aria-label="Channel" name="channel" options={options} defaultValue="sms" />
      </form>,
    );
    const form = container.querySelector("form");
    expect(form === null ? null : new FormData(form).get("channel")).toBe("sms");
  });

  it("selects on click", async () => {
    const onChange = vi.fn<(value: string) => void>();
    render(<Controlled onChange={onChange} />);
    await userEvent.click(screen.getByText("Push"));
    expect(onChange).toHaveBeenCalledWith("push");
    expect(isChecked("Push")).toBe(true);
  });

  it("moves and selects with ArrowDown and ArrowRight", async () => {
    const onChange = vi.fn<(value: string) => void>();
    render(<Controlled onChange={onChange} />);
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Email" }));

    // Radix checks a radio that gets focus while an arrow key is held down, as a browser's keyup
    // comes after the focus moves.
    await userEvent.keyboard("{ArrowDown>}");
    await userEvent.keyboard("{/ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "SMS" }));
    expect(isChecked("SMS")).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith("sms");

    await userEvent.keyboard("{ArrowRight>}");
    await userEvent.keyboard("{/ArrowRight}");
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Push" }));
    expect(isChecked("Push")).toBe(true);
    expect(onChange).toHaveBeenLastCalledWith("push");
  });

  it("is uncontrolled with defaultValue and lays out in a row", () => {
    render(
      <RadioGroup aria-label="Channel" options={options} defaultValue="sms" direction="row" />,
    );
    expect(isChecked("SMS")).toBe(true);
    expect(
      screen.getByRole("radiogroup", { name: "Channel" }).querySelector(".flex-row"),
    ).not.toBeNull();
  });

  it("disables every option when disabled, or one option", () => {
    const { rerender } = render(
      <RadioGroup
        aria-label="Channel"
        options={[...options, { value: "fax", label: "Fax", disabled: true }]}
      />,
    );
    expect(screen.getByRole<HTMLButtonElement>("radio", { name: "Fax" }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("radio", { name: "SMS" }).disabled).toBe(false);
    rerender(<RadioGroup aria-label="Channel" options={options} disabled />);
    expect(screen.getAllByRole<HTMLButtonElement>("radio").every((radio) => radio.disabled)).toBe(
      true,
    );
  });

  it("draws each option as a card whose whole box selects it, with its icon", async () => {
    const onChange = vi.fn<(value: string) => void>();
    render(
      <RadioGroup
        label="Second step"
        variant="card"
        onChange={onChange}
        options={[
          { value: "passkey", label: "Passkey", icon: <svg data-testid="key" /> },
          { value: "totp", label: "Authenticator app", description: "A 6-digit code" },
        ]}
      />,
    );
    const card = screen.getByText("A 6-digit code").closest("label");
    expect(card?.className).toEqual(expect.stringContaining("cursor-pointer"));
    expect(card?.className).toEqual(expect.stringContaining("rounded-md"));
    expect(screen.getByTestId("key").parentElement?.getAttribute("aria-hidden")).toBe("true");

    // A click anywhere on the card, not only on its dot, selects it.
    await userEvent.click(screen.getByText("A 6-digit code"));
    expect(onChange).toHaveBeenLastCalledWith("totp");
    expect(isChecked("Authenticator app")).toBe(true);
  });
});
