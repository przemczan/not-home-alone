import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
// oxlint-disable-next-line import/no-unassigned-import -- stands in for the browser APIs jsdom lacks.
import "./browser-stubs.ts";

afterEach(() => {
  cleanup();
});
