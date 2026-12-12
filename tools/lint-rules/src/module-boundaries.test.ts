import { describe, test, expect } from "vitest";
import { moduleBoundaryViolation, modulePackageViolation } from "./module-boundaries.ts";
import { isTestFile, placeOf } from "./module-layout.ts";

function violation(importerPath: string, targetPath: string, typeOnly = false): string | undefined {
  return moduleBoundaryViolation({
    importer: placeOf(importerPath),
    importerIsTest: isTestFile(importerPath),
    target: placeOf(targetPath),
    typeOnly,
  });
}

function packageViolation(importerPath: string, packageName: string): string | undefined {
  return modulePackageViolation(placeOf(importerPath), isTestFile(importerPath), packageName);
}

describe("between modules", () => {
  test("another module is imported through its public entry", () => {
    expect(
      violation("src/modules/work/application/a.ts", "src/modules/people/index.ts"),
    ).toBeUndefined();
    expect(violation("src/app.module.ts", "src/modules/work/index.js")).toBeUndefined();
  });

  test("another module's layers, wiring and other folders are private", () => {
    for (const target of [
      "src/modules/people/domain/person.js",
      "src/modules/people/ports/a.js",
      "src/modules/people/application/a.js",
      "src/modules/people/adapters/sqlite/a.js",
      "src/modules/people/people.module.js",
      "src/modules/people/helpers/a.js",
    ]) {
      expect(violation("src/modules/work/application/a.ts", target), target).toMatch(
        /only through its public entry, modules\/people\/index\.ts/,
      );
    }
    expect(violation("src/app.module.ts", "src/modules/work/work.module.js")).toMatch(
      /public entry/,
    );
  });

  test("tests are held to the module boundary too", () => {
    expect(
      violation("src/modules/work/application/a.test.ts", "src/modules/people/domain/b.js"),
    ).toMatch(/public entry/);
  });

  test("only tests reach another module's fixtures, through its test entry", () => {
    expect(
      violation("src/modules/work/application/a.test.ts", "src/modules/people/index.fixtures.js"),
    ).toBeUndefined();
    expect(
      violation("src/modules/work/application/a.ts", "src/modules/people/index.fixtures.js"),
    ).toMatch(/public entry/);
    expect(
      violation(
        "src/modules/work/application/a.test.ts",
        "src/modules/people/domain/b.fixtures.js",
      ),
    ).toMatch(/public entry/);
  });

  test("a domain takes another module's public entry as types only, its values from its domain entry", () => {
    const domain = "src/modules/work/domain/a.ts";
    expect(violation(domain, "src/modules/engine/index.js", true)).toBeUndefined();
    expect(violation(domain, "src/modules/engine/index.domain.js")).toBeUndefined();
    expect(violation(domain, "src/modules/engine/index.js")).toMatch(
      /only with `import type`, and its values from modules\/engine\/index\.domain\.ts/,
    );
    expect(
      violation("src/modules/work/domain/a.test.ts", "src/modules/engine/index.js"),
    ).toBeUndefined();
    expect(
      violation("src/modules/work/application/a.ts", "src/modules/engine/index.js"),
    ).toBeUndefined();
  });

  test("a domain entry re-exports only its own module's domain", () => {
    const entry = "src/modules/engine/index.domain.ts";
    expect(violation(entry, "src/modules/engine/domain/engines.js")).toBeUndefined();
    for (const target of [
      "src/modules/engine/application/a.js",
      "src/modules/engine/engine.module.js",
      "src/modules/people/index.domain.js",
      "src/platform/events/domain-event.js",
    ]) {
      expect(violation(entry, target), target).toMatch(
        /index\.domain\.ts re-exports only its own domain\//,
      );
    }
  });

  test("the platform imports no module, not even its entry", () => {
    expect(violation("src/platform/events/event-bus.ts", "src/modules/work/index.js")).toMatch(
      /src\/platform\/ is below the modules/,
    );
  });
});

describe("inside a module", () => {
  test("a layer imports its own and the inner layers", () => {
    for (const [importer, target] of [
      ["domain/a.ts", "domain/b.js"],
      ["ports/a.ts", "domain/b.js"],
      ["application/a.ts", "ports/b.js"],
      ["application/a.ts", "domain/b.js"],
      ["adapters/http/a.ts", "application/b.js"],
      ["adapters/sqlite/a.ts", "adapters/sqlite/b.schema.js"],
    ] as const) {
      expect(
        violation(`src/modules/work/${importer}`, `src/modules/work/${target}`),
      ).toBeUndefined();
    }
  });

  test("a layer never imports an outer layer", () => {
    for (const [importer, target] of [
      ["domain/a.ts", "ports/b.js"],
      ["domain/a.ts", "adapters/b.js"],
      ["ports/a.ts", "application/b.js"],
      ["application/a.ts", "adapters/http/b.js"],
    ] as const) {
      expect(
        violation(`src/modules/work/${importer}`, `src/modules/work/${target}`),
        `${importer} → ${target}`,
      ).toMatch(/layers import only inward: adapters → application → ports → domain/);
    }
  });

  test("the root files import every layer, and no layer imports them", () => {
    expect(
      violation("src/modules/work/work.module.ts", "src/modules/work/adapters/a.js"),
    ).toBeUndefined();
    expect(
      violation("src/modules/work/index.ts", "src/modules/work/application/a.js"),
    ).toBeUndefined();
    expect(violation("src/modules/work/application/a.ts", "src/modules/work/index.js")).toMatch(
      /imports index\.ts, which wires the module or opens it to others/,
    );
  });

  test("a folder that is no layer is refused", () => {
    expect(violation("src/modules/work/application/a.ts", "src/modules/work/helpers/b.js")).toMatch(
      /modules\/work\/helpers\/ is not a layer/,
    );
  });

  test("tests may wire the layers together", () => {
    expect(
      violation("src/modules/work/application/a.test.ts", "src/modules/work/adapters/b.js"),
    ).toBeUndefined();
  });
});

describe("the top-level files", () => {
  test("neither the modules nor the platform import them", () => {
    for (const importer of [
      "src/modules/work/application/a.ts",
      "src/modules/work/work.module.ts",
      "src/platform/health/health.module.ts",
    ]) {
      expect(violation(importer, "src/app.module.js"), importer).toMatch(
        /src\/app\.module\.ts is above the modules and the platform/,
      );
    }
  });

  test("they import each other, and tests may import them", () => {
    expect(violation("src/main.ts", "src/server.js")).toBeUndefined();
    expect(violation("src/modules/work/adapters/a.test.ts", "src/app.module.js")).toBeUndefined();
  });
});

describe("the platform from a module", () => {
  test("domain and ports use only the domain event base class", () => {
    for (const layer of ["domain", "ports"]) {
      const importer = `src/modules/work/${layer}/a.ts`;
      expect(violation(importer, "src/platform/events/domain-event.js")).toBeUndefined();
      expect(violation(importer, "src/platform/events/event-bus.js")).toMatch(
        new RegExp(`${layer} uses only src/platform/events/domain-event\\.ts`),
      );
    }
  });

  test("application and adapters use all of it", () => {
    expect(
      violation("src/modules/work/application/a.ts", "src/platform/events/event-bus.js"),
    ).toBeUndefined();
    expect(
      violation("src/modules/work/adapters/a.ts", "src/platform/database/database.js"),
    ).toBeUndefined();
  });
});

describe("the contracts", () => {
  test("only adapters use them", () => {
    expect(
      packageViolation("src/modules/work/adapters/http/a.ts", "@nothomealone/contracts"),
    ).toBeUndefined();
    for (const layer of ["domain", "ports", "application"]) {
      expect(packageViolation(`src/modules/work/${layer}/a.ts`, "@nothomealone/contracts")).toMatch(
        /only adapters map to and from the contracts/,
      );
    }
  });

  test("the platform and tests may use them, and other packages are not this rule's", () => {
    expect(
      packageViolation("src/platform/websocket/a.ts", "@nothomealone/contracts"),
    ).toBeUndefined();
    expect(
      packageViolation("src/modules/work/domain/a.test.ts", "@nothomealone/contracts"),
    ).toBeUndefined();
    expect(packageViolation("src/modules/work/domain/a.ts", "zod")).toBeUndefined();
  });
});
