import { test, expect } from "vitest";
import { webLayerViolation, webPlaceOf } from "./web-layers.ts";

function violation(importerPath: string, targetPath: string): string | undefined {
  return webLayerViolation(webPlaceOf(importerPath), webPlaceOf(targetPath));
}

test("a surface uses the shell, the API and its own files", () => {
  expect(violation("src/surfaces/now/now-page.tsx", "src/shell/desk.tsx")).toBeUndefined();
  expect(violation("src/surfaces/now/now-page.tsx", "src/api/api-client.ts")).toBeUndefined();
  expect(
    violation("src/surfaces/now/now-page.tsx", "src/surfaces/now/needs-you.tsx"),
  ).toBeUndefined();
});

test("a surface never imports another", () => {
  expect(violation("src/surfaces/now/now-page.tsx", "src/surfaces/work/board.tsx")).toMatch(
    /The now surface imports the work surface/,
  );
});

test("the shell imports the API but no surface", () => {
  expect(
    violation("src/shell/status-strip.tsx", "src/api/event-stream-provider.tsx"),
  ).toBeUndefined();
  expect(violation("src/shell/shell.tsx", "src/surfaces/now/now-page.tsx")).toMatch(
    /The shell frames the surfaces and never imports one/,
  );
});

test("the API imports neither the shell nor a surface", () => {
  expect(violation("src/api/event-stream.ts", "src/shell/desk.tsx")).toMatch(
    /src\/api\/ is the web's side/,
  );
  expect(violation("src/api/event-stream.ts", "src/surfaces/now/now-page.tsx")).toMatch(
    /src\/api\/ is the web's side/,
  );
});

test("only the composition files import the composition files", () => {
  expect(violation("src/main.tsx", "src/app.tsx")).toBeUndefined();
  expect(violation("src/router.tsx", "src/surfaces/now/now-page.tsx")).toBeUndefined();
  expect(violation("src/shell/rail.tsx", "src/router.tsx")).toMatch(/src\/router composes the app/);
});

test("src/ holds no other folder", () => {
  expect(violation("src/shell/rail.tsx", "src/utils/format.ts")).toMatch(
    /src\/utils\/ is none of the web's areas/,
  );
});

test("files outside src/ are not the layout's to guard", () => {
  expect(violation("e2e/shell.e2e.ts", "src/router.tsx")).toBeUndefined();
  expect(violation("vitest.config.ts", "vite.config.ts")).toBeUndefined();
});
