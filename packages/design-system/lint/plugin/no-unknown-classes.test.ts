import { describe, expect, it } from "vitest";
import { findUnknownClasses, noUnknownClasses } from "./no-unknown-classes.ts";
import { testRule } from "./rule-tester.ts";
import { generatesCss } from "./tailwind.ts";

describe("generatesCss (Tailwind with theme.css)", () => {
  it.each(["text-gray-500", "shadow-2xl", "rounded-3xl", "foo", "hover:text-gray-500"])(
    "rejects %s",
    (candidate) => {
      expect(generatesCss(candidate)).toBe(false);
    },
  );

  it.each([
    "flex",
    "p-1.5",
    "text-foreground",
    "bg-card",
    "hover:bg-indicator",
    "dark:bg-card",
    "data-[state=open]:bg-card",
    "left-(--nha-menu-x)",
    "type-body",
    "z-modal",
    "rounded-md",
    "group",
    "peer/row",
    "group-hover:text-foreground",
  ])("accepts %s", (candidate) => {
    expect(generatesCss(candidate)).toBe(true);
  });

  it("finds the unknown classes of a list", () => {
    expect(findUnknownClasses("flex text-gray-500  gap-2 shadow-2xl")).toEqual([
      "text-gray-500",
      "shadow-2xl",
    ]);
  });
});

testRule("no-unknown-classes", noUnknownClasses, {
  valid: [
    `<div className="flex gap-2 p-1.5 text-foreground hover:bg-indicator" />`,
    `<div className="group"><span className="group-hover:text-muted-foreground" /></div>`,
    "<div className={`flex ${open ? 'bg-card' : ''} gap-${n} p-${n}x`} />",
    `const c = cn("flex", on && "bg-card", { "text-muted-foreground": muted }, className);`,
    `const v = cva("flex", { variants: { size: { sm: "h-8" } }, compoundVariants: [{ size: "sm", class: "p-2" }], defaultVariants: { size: "sm" } });`,
    `const label = "text-gray-500"; // not a class list`,
    `<div className="" />`,
  ],
  invalid: [
    { code: `<div className="text-gray-500 flex" />`, errors: ['"text-gray-500"'] },
    {
      code: `<div className="shadow-2xl rounded-3xl" />`,
      errors: ['"shadow-2xl"', '"rounded-3xl"'],
    },
    { code: "<div className={`flex shadow-2xl ${x}`} />", errors: ['"shadow-2xl"'] },
    { code: "<div className={`flex ${on ? 'rounded-3xl' : 'p-2'}`} />", errors: ['"rounded-3xl"'] },
    {
      code: `const c = cn("flex", on && "hover:text-gray-500");`,
      errors: ['"hover:text-gray-500"'],
    },
    {
      code: `const v = cva("rounded-3xl", { variants: { tone: { a: "text-gray-500" } } });`,
      errors: ['"rounded-3xl"', '"text-gray-500"'],
    },
    { code: `<Card bodyClassName="foo" />`, errors: ['"foo"'] },
  ],
});
