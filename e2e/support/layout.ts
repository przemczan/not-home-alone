import { expect, type Locator, type Page } from "@playwright/test";

/** Below this width the app lays out for a phone (the shell's `md` breakpoint). */
const PHONE_WIDTH_BELOW = 768;

/** The smallest touch target and text size, from docs/design-system/spec.md › Sizes. */
const SMALLEST_TARGET_PX = 44;
const SMALLEST_TEXT_PX = 14;

/** Whether the page is laid out for a phone. */
export function isPhone(page: Page): boolean {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error("The page has no fixed viewport");
  return viewport.width < PHONE_WIDTH_BELOW;
}

/** A form opens as a bottom sheet on a phone and as a centred dialog from 768px (spec.md › Forms). */
export async function expectFormOpensForTheWidth(page: Page, form: Locator): Promise<void> {
  // Measured once the sheet or dialog has finished opening.
  await page.evaluate(() =>
    Promise.all(
      document.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const viewport = page.viewportSize();
  const box = await form.boundingBox();
  if (viewport === null || box === null) throw new Error("The form has no box on the page");
  if (isPhone(page)) {
    expect(box.y + box.height, "the sheet's foot").toBeCloseTo(viewport.height, 0);
    expect(box.width, "the sheet's width").toBeCloseTo(viewport.width, 0);
  } else {
    expect(box.y + box.height, "the dialog's foot").toBeLessThan(viewport.height);
    expect(box.width, "the dialog's width").toBeLessThanOrEqual(560);
  }
}

interface LayoutLimits {
  readonly smallestTargetPx: number;
  readonly smallestTextPx: number;
  readonly checkSidewaysScroll: boolean;
}

/**
 * Checks the screen as it shows now: every visible control and tappable row is at least 44 × 44px,
 * no visible text is under 14px, and at phone width the page doesn't scroll sideways. Each failure
 * names the element, so one run lists them all.
 */
export async function expectTouchFriendly(page: Page): Promise<void> {
  // Let transitions (a dialog or sheet opening, a toast sliding in) end before measuring.
  // One cancelled meanwhile (a transition replaced by the next) rejects, and has ended as well.
  await page.evaluate(() =>
    Promise.all(
      document.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const limits: LayoutLimits = {
    smallestTargetPx: SMALLEST_TARGET_PX,
    smallestTextPx: SMALLEST_TEXT_PX,
    checkSidewaysScroll: isPhone(page),
  };
  const failures = await page.evaluate(layoutFailures, limits);
  expect(failures, `layout at ${page.url()}`).toEqual([]);
}

/** Runs in the page: answers every way the screen breaks the limits. Self-contained, as it is serialised. */
function layoutFailures(limits: LayoutLimits): string[] {
  const CONTROLS = [
    "a[href]",
    "button",
    "input:not([type=hidden])",
    "select",
    "textarea",
    "summary",
    "[role=button]",
    "[role=link]",
    "[role=switch]",
    "[role=checkbox]",
    "[role=radio]",
    "[role=menuitem]",
    "[role=menuitemradio]",
    "[role=tab]",
    "[role=option]",
  ].join(",");

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends this function alone.
  function describe(element: Element): string {
    const name =
      element.getAttribute("aria-label") ??
      (element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    return `<${element.tagName.toLowerCase()}> "${name}"`;
  }

  /** Visible, and not a visually hidden element kept for assistive technology. */
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends this function alone.
  function isShown(element: Element): boolean {
    if (!element.checkVisibility({ opacityProperty: false, visibilityProperty: true }))
      return false;
    const box = element.getBoundingClientRect();
    return box.width > 1 && box.height > 1;
  }

  /**
   * What a tap lands on: a box, a radio dot or a switch is tapped through the label around it, and
   * a text field through the bordered box the design system draws around its `<input>`.
   */
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends this function alone.
  function tappedElement(control: Element): Element {
    if (control instanceof HTMLInputElement && ["checkbox", "radio"].includes(control.type)) {
      return control.closest("label") ?? control;
    }
    const isField =
      control instanceof HTMLInputElement ||
      control instanceof HTMLSelectElement ||
      control instanceof HTMLTextAreaElement;
    const box = control.parentElement;
    if (isField && box !== null && Number.parseFloat(getComputedStyle(box).borderTopWidth) > 0) {
      return box;
    }
    return control;
  }

  /**
   * The area a tap reaches: a small icon button grows its target with an absolutely placed
   * pseudo-element (the `hit-area` utility).
   */
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends this function alone.
  function tapArea(tapped: Element): { width: number; height: number } {
    const box = tapped.getBoundingClientRect();
    let width = box.width;
    let height = box.height;
    for (const pseudo of ["::before", "::after"]) {
      const style = getComputedStyle(tapped, pseudo);
      if (style.content === "none" || style.position !== "absolute") continue;
      width = Math.max(width, Number.parseFloat(style.width) || 0);
      height = Math.max(height, Number.parseFloat(style.height) || 0);
    }
    return { width, height };
  }

  const failures: string[] = [];
  // A rounding of the layout may leave a 44px box at 43.99px.
  const tolerance = 0.5;

  for (const control of document.querySelectorAll(CONTROLS)) {
    const tapped = tappedElement(control);
    if (!isShown(tapped)) continue;
    const { width, height } = tapArea(tapped);
    if (
      width + tolerance < limits.smallestTargetPx ||
      height + tolerance < limits.smallestTargetPx
    ) {
      failures.push(
        `${describe(tapped)} is ${String(Math.round(width))} × ${String(Math.round(height))}px`,
      );
    }
  }

  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const reported = new Set<Element>();
  for (let node = texts.nextNode(); node !== null; node = texts.nextNode()) {
    const parent = node.parentElement;
    if (parent === null || reported.has(parent) || (node.textContent ?? "").trim() === "") continue;
    if (!isShown(parent)) continue;
    const size = Number.parseFloat(getComputedStyle(parent).fontSize);
    if (size + tolerance < limits.smallestTextPx) {
      reported.add(parent);
      failures.push(`${describe(parent)} has ${String(size)}px text`);
    }
  }

  if (limits.checkSidewaysScroll) {
    const { scrollWidth, clientWidth } = document.documentElement;
    if (scrollWidth > clientWidth) {
      failures.push(
        `the page scrolls sideways: ${String(scrollWidth)}px in ${String(clientWidth)}px`,
      );
    }
  }
  return failures;
}
