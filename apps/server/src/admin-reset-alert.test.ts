import { afterEach, describe, expect, it, vi } from "vitest";
import { deliveredAdminResetAlert } from "./admin-reset-alert.ts";
import type { NotificationRequest } from "./platform/notifications/index.ts";
import { silentLogger } from "./test-support/test-app.ts";

const request = {
  familyId: "family",
  admin: { id: "ola", displayName: "Ola Nowak" },
  otherAdminIds: ["bea", "cy"],
};

describe("deliveredAdminResetAlert", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("delivers admin-reset to the other admins, linking to the audit log", async () => {
    const delivered: NotificationRequest[] = [];
    const alert = deliveredAdminResetAlert(
      {
        deliver: (each) => {
          delivered.push(each);
          return Promise.resolve();
        },
      },
      silentLogger,
    );

    await alert.adminReset(request);

    expect(delivered).toEqual([
      {
        type: "admin-reset",
        recipients: { kind: "members", memberIds: ["bea", "cy"] },
        params: { adminName: "Ola Nowak" },
        link: "/settings/audit-log",
      },
    ]);
  });

  it("logs a delivery that throws and settles", async () => {
    const error = vi.spyOn(silentLogger, "error");
    const alert = deliveredAdminResetAlert(
      {
        deliver: () => {
          throw new Error("undeclared");
        },
      },
      silentLogger,
    );

    await expect(alert.adminReset(request)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ memberId: "ola" }),
      expect.any(String),
    );
  });
});
