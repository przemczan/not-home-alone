import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field } from "../Field/index.ts";
import { Input } from "../Input/index.ts";
import { FieldGroup } from "./FieldGroup.tsx";

describe("FieldGroup", () => {
  it("is a fieldset named by its legend", () => {
    render(
      <FieldGroup legend="When">
        <Field label="Date">
          <Input />
        </Field>
      </FieldGroup>,
    );
    const group = screen.getByRole("group", { name: "When" });
    expect(group.tagName).toBe("FIELDSET");
    expect(group.querySelector("legend")?.textContent).toBe("When");
    expect(group.contains(screen.getByRole("textbox", { name: "Date" }))).toBe(true);
  });

  it("disables the controls inside when disabled", () => {
    render(
      <FieldGroup legend="When" disabled>
        <Field label="Date">
          <Input />
        </Field>
      </FieldGroup>,
    );
    expect(
      screen.getByRole<HTMLInputElement>("textbox", { name: "Date" }).matches(":disabled"),
    ).toBe(true);
  });

  it("leaves the controls enabled by default", () => {
    render(
      <FieldGroup legend="When">
        <Field label="Date">
          <Input />
        </Field>
      </FieldGroup>,
    );
    expect(screen.getByRole("textbox", { name: "Date" }).matches(":disabled")).toBe(false);
  });
});
