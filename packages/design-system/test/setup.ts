import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
// oxlint-disable-next-line import/no-unassigned-import -- stands in for the browser APIs jsdom lacks.
import "./browser-stubs.ts";

afterEach(async () => {
  cleanup();
  // Tiptap destroys an unmounted editor on a 1ms timer; waiting it out lets that run while
  // jsdom's window is still there, not after the test file's environment is torn down.
  await new Promise((resolve) => setTimeout(resolve, 1));
});
