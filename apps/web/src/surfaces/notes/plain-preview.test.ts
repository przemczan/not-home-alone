import { describe, expect, it } from "vitest";
import { plainPreview } from "./plain-preview.ts";

describe("plainPreview", () => {
  it("drops headings, bullets and numbers and joins the lines", () => {
    expect(plainPreview("## Before\n\n- Check the weather\n1. Fill the tank\n> Keys at 6")).toBe(
      "Before Check the weather Fill the tank Keys at 6",
    );
  });

  it("keeps the words of emphasis, code and links", () => {
    expect(
      plainPreview("A **red** scarf, _wool_, `size M`, ~~old~~ [shop](https://shop.example)"),
    ).toBe("A red scarf, wool, size M, old shop");
  });

  it("keeps marks that aren't Markdown syntax", () => {
    expect(plainPreview("2 * 3 = 6 and snake_case_name")).toBe("2 * 3 = 6 and snake_case_name");
  });

  it("leaves an emphasis cut off by the preview's end as it is", () => {
    expect(plainPreview("Call **before")).toBe("Call **before");
  });
});
