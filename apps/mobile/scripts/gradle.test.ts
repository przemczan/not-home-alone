import { describe, expect, it } from "vitest";
import { findJdk, type JdkProbes, keepLine, NO_JDK_MESSAGE, parseJavaMajor } from "./gradle.ts";

function probes(options: {
  files?: string[];
  versions?: Record<string, number>;
  onPath?: string | null;
  jvm?: string[];
}): JdkProbes {
  const files = new Set(options.files ?? []);
  return {
    exists: (file) => files.has(file),
    list: () => options.jvm ?? [],
    majorVersion: (java) => options.versions?.[java] ?? null,
    onPath: () => options.onPath ?? null,
  };
}

describe("findJdk", () => {
  it("prefers JAVA_HOME", () => {
    const jdk = findJdk(
      { JAVA_HOME: "/opt/jdk" },
      probes({
        files: ["/opt/jdk/bin/java"],
        versions: { "/opt/jdk/bin/java": 21, "/usr/bin/java": 25 },
        onPath: "/usr/bin/java",
      }),
    );
    expect(jdk).toEqual({ home: "/opt/jdk", java: "/opt/jdk/bin/java", major: 21 });
  });

  it("falls back to java on PATH when JAVA_HOME has no java", () => {
    const jdk = findJdk(
      { JAVA_HOME: "/gone" },
      probes({ versions: { "/usr/bin/java": 17 }, onPath: "/usr/bin/java" }),
    );
    expect(jdk).toEqual({ home: null, java: "/usr/bin/java", major: 17 });
  });

  it("then takes the newest folder of /usr/lib/jvm that has java", () => {
    const jdk = findJdk(
      {},
      probes({
        jvm: ["java-17-openjdk", "java-21-openjdk", "java-9-openjdk", "empty"],
        files: [
          "/usr/lib/jvm/java-17-openjdk/bin/java",
          "/usr/lib/jvm/java-21-openjdk/bin/java",
          "/usr/lib/jvm/java-9-openjdk/bin/java",
        ],
        versions: { "/usr/lib/jvm/java-21-openjdk/bin/java": 21 },
      }),
    );
    expect(jdk?.home).toBe("/usr/lib/jvm/java-21-openjdk");
  });

  it("rejects a JDK older than 17", () => {
    const jdk = findJdk(
      { JAVA_HOME: "/opt/old" },
      probes({ files: ["/opt/old/bin/java"], versions: { "/opt/old/bin/java": 11 } }),
    );
    expect(jdk).toBeNull();
  });

  it("finds none when nothing is there, and the message names JDK 21", () => {
    expect(findJdk({}, probes({}))).toBeNull();
    expect(NO_JDK_MESSAGE).toContain("JDK 21");
  });
});

describe("parseJavaMajor", () => {
  it.each([
    ['openjdk version "21.0.2" 2024-01-16', 21],
    ['java version "1.8.0_392"', 8],
    ['openjdk version "17" 2021-09-14', 17],
  ])("reads %s", (output, major) => {
    expect(parseJavaMajor(output)).toBe(major);
  });

  it("reads nothing from other text", () => {
    expect(parseJavaMajor("command not found")).toBeNull();
  });
});

describe("keepLine", () => {
  it.each([
    "> Task :shared:compileKotlinJvm UP-TO-DATE",
    "> Task :shared:processResources NO-SOURCE",
    "> Task :shared:compileKotlinJvm FROM-CACHE",
    "> Task :shared:jvmTest SKIPPED",
    "",
    "   ",
  ])("drops %j", (line) => {
    expect(keepLine(line)).toBe(false);
  });

  it.each([
    "> Task :shared:compileKotlinJvm",
    "> Task :shared:jvmTest FAILED",
    "BUILD SUCCESSFUL in 4s",
    "FAILURE: Build failed with an exception.",
    "ShareTest > works() PASSED",
  ])("keeps %j", (line) => {
    expect(keepLine(line)).toBe(true);
  });
});
