import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  POLKIT_RULE_NAME,
  SERVICE_USER,
  VERIFY_UNIT,
  APPLY_UNIT,
  APP_UNIT,
  GIT_CHECK_UNIT,
  BUILD_UNIT,
  SWITCH_UNIT,
} from "./paths.ts";

// The rule as the installer copies it into /etc/polkit-1/rules.d/, run as polkitd runs it: a script
// that calls polkit.addRule() with a function of the action and the subject.
const ruleText = await readFile(
  new URL(`../../../deploy/polkit/${POLKIT_RULE_NAME}`, import.meta.url),
  "utf8",
);

type Rule = (action: unknown, subject: unknown) => unknown;

const RESULT = { YES: "yes", NO: "no", AUTH_ADMIN: "auth_admin", NOT_HANDLED: "not_handled" };

/** The rules the file adds, evaluated in a context with a fake `polkit`. */
function loadRules(): Rule[] {
  const rules: Rule[] = [];
  runInNewContext(ruleText, {
    polkit: { Result: RESULT, addRule: (rule: Rule) => rules.push(rule), log: () => undefined },
  });
  return rules;
}

interface Request {
  readonly id?: string;
  readonly unit?: string;
  readonly verb?: string;
  readonly user?: string;
}

/** What the rule answers for systemd asking whether `user` may `verb` the unit. */
function decide(request: Request = {}): unknown {
  const details: Record<string, string> = {
    unit: request.unit ?? VERIFY_UNIT,
    verb: request.verb ?? "start",
  };
  const action = {
    id: request.id ?? "org.freedesktop.systemd1.manage-units",
    lookup: (key: string) => details[key],
  };
  const subject = { user: request.user ?? SERVICE_USER, local: false, active: false };
  const [rule] = loadRules();
  if (rule === undefined) throw new Error("The file adds no rule");
  return rule(action, subject);
}

describe("the polkit rule", () => {
  it("adds one rule", () => {
    expect(loadRules()).toHaveLength(1);
  });

  it.each([VERIFY_UNIT, GIT_CHECK_UNIT, BUILD_UNIT, SWITCH_UNIT])(
    "lets the service user start %s",
    (unit) => {
      expect(decide({ unit })).toBe(RESULT.YES);
    },
  );

  it.each<[string, Request]>([
    ["another user", { user: "alice" }],
    ["root", { user: "root" }],
    ["the apply unit", { unit: APPLY_UNIT }],
    ["the app's own unit", { unit: APP_UNIT }],
    ["a unit named like it", { unit: `${VERIFY_UNIT}.d` }],
    ["stop", { verb: "stop" }],
    ["stopping the build", { unit: BUILD_UNIT, verb: "stop" }],
    ["another user starting the build", { unit: BUILD_UNIT, user: "alice" }],
    ["another user starting the switch", { unit: SWITCH_UNIT, user: "alice" }],
    ["restart", { verb: "restart" }],
    ["another action", { id: "org.freedesktop.systemd1.manage-unit-files" }],
  ])("decides nothing for %s, leaving polkit's defaults", (_, request) => {
    expect(decide(request)).toBeUndefined();
  });

  // polkitd's JavaScript engine runs ES5 rules files.
  it("is written in ES5", () => {
    const code = ruleText.replaceAll(/^\s*\/\/.*$/gm, "");
    expect(code).not.toMatch(/=>|`|\b(?:let|const|class)\b|\.\.\./);
  });
});
