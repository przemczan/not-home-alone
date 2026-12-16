import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Field } from "../Field/index.ts";
import { Input } from "../Input/index.ts";
import { FormDialog, type FormDialogProps } from "./FormDialog.tsx";

/** A matchMedia stand-in that matches every `min-width` query (wide) or none (a phone). */
function stubMatchMedia(wide: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) =>
    Object.assign(new EventTarget(), {
      matches: wide && query.includes("min-width"),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
    }),
  );
}

type Props = Partial<Omit<FormDialogProps, "onSubmit" | "primary">> & {
  readonly onSubmit?: () => void;
  readonly loading?: boolean;
  readonly disabled?: boolean;
  readonly failWith?: string;
};

function Harness({ onSubmit, loading, disabled, failWith, onOpenChange, ...rest }: Props) {
  const [error, setError] = useState<string | undefined>(undefined);
  return (
    <FormDialog
      open
      onOpenChange={onOpenChange ?? (() => undefined)}
      title="New folder"
      primary={{
        label: "Make the folder",
        loading: loading ?? false,
        ...(disabled === undefined ? {} : { disabled }),
      }}
      cancelLabel="Cancel"
      closeLabel="Close"
      {...rest}
      onSubmit={() => {
        onSubmit?.();
        setError(failWith);
      }}
    >
      <Field label="Name" error={error}>
        <Input />
      </Field>
    </FormDialog>
  );
}

describe("FormDialog", () => {
  beforeEach(() => stubMatchMedia(true));
  afterEach(() => vi.unstubAllGlobals());

  it("opens a Radix dialog with a form-width panel from 768px", () => {
    render(<Harness />);
    const dialog = screen.getByRole("dialog", { name: "New folder" });
    expect(dialog.classList).toContain("w-form");
    expect(document.body.querySelector("[data-vaul-drawer]")).toBeNull();
  });

  it("opens the bottom sheet under 768px", () => {
    stubMatchMedia(false);
    render(<Harness />);
    const sheet = screen.getByRole("dialog", { name: "New folder" });
    expect(sheet.classList).toContain("bottom-0");
    expect(sheet.classList).not.toContain("w-form");
    expect(sheet.querySelector("[data-vaul-handle]")).not.toBeNull();
  });

  it("calls onSubmit once from the primary button", async () => {
    const onSubmit = vi.fn<() => void>();
    render(<Harness onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole("button", { name: "Make the folder" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("moves focus to the first field the submit left with an error", async () => {
    render(<Harness failWith="Enter a name" />);
    await userEvent.click(screen.getByRole("button", { name: "Make the folder" }));
    const input = screen.getByRole("textbox", { name: "Name" });
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(input);
  });

  it("makes the fields read-only and the primary busy while it saves, and doesn't submit", async () => {
    const onSubmit = vi.fn<() => void>();
    render(<Harness loading onSubmit={onSubmit} />);
    const dialog = screen.getByRole("dialog", { name: "New folder" });
    const input = within(dialog).getByRole("textbox", { name: "Name" });
    expect(input.matches(":disabled")).toBe(true);
    expect(input.closest("fieldset")?.disabled).toBe(true);
    const primary = within(dialog).getByRole("button", { name: "Make the folder" });
    expect(primary.getAttribute("aria-busy")).toBe("true");
    await userEvent.click(primary);
    dialog.querySelector("form")?.requestSubmit();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("disables the primary and submits nothing, Enter neither, while it can't be sent, the fields staying editable", async () => {
    const onSubmit = vi.fn<() => void>();
    render(<Harness disabled onSubmit={onSubmit} />);
    const dialog = screen.getByRole("dialog", { name: "New folder" });
    const primary = within(dialog).getByRole("button", { name: "Make the folder" });
    expect(primary.matches(":disabled")).toBe(true);
    const input = within(dialog).getByRole("textbox", { name: "Name" });
    expect(input.matches(":disabled")).toBe(false);
    await userEvent.type(input, "Holidays{Enter}");
    expect(input instanceof HTMLInputElement && input.value).toBe("Holidays");
    await userEvent.click(primary);
    dialog.querySelector("form")?.requestSubmit();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("makes the primary the danger button when submitting is the destructive answer", () => {
    render(
      <FormDialog
        open
        onOpenChange={() => undefined}
        title="Turn down Cinema trip?"
        primary={{ label: "Turn down", variant: "danger" }}
        cancelLabel="Cancel"
        closeLabel="Close"
        onSubmit={() => undefined}
      />,
    );
    const primary = screen.getByRole("button", { name: "Turn down" });
    expect(primary.classList).toContain("bg-destructive");
    expect(primary.getAttribute("type")).toBe("submit");
  });

  it("asks to close from Cancel", async () => {
    const onOpenChange = vi.fn<(open: boolean) => void>();
    render(<Harness onOpenChange={onOpenChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
