import { afterEach, describe, expect, it, vi } from "vitest";
import { deliveredAssistantConnectedNotice } from "./assistant-connected-notice.ts";
import type { NotificationRequest } from "./platform/notifications/index.ts";
import { silentLogger } from "./test-support/test-app.ts";

const connected = { memberId: "ola", name: "Claude" };

describe("deliveredAssistantConnectedNotice", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("tells the member alone, linking to their assistants", () => {
    const delivered: NotificationRequest[] = [];
    const deliver = (each: NotificationRequest): Promise<void> => {
      delivered.push(each);
      return Promise.resolve();
    };
    deliveredAssistantConnectedNotice({ deliver }, silentLogger).assistantConnected(connected);

    expect(delivered).toEqual([
      {
        type: "assistant-connected",
        recipients: { kind: "members", memberIds: ["ola"] },
        params: { name: "Claude" },
        link: "/account/assistants",
      },
    ]);
  });

  it("logs a delivery that throws, and never fails the sign-in", async () => {
    const error = vi.spyOn(silentLogger, "error");
    const notice = deliveredAssistantConnectedNotice(
      {
        deliver: () => {
          throw new Error("undeclared");
        },
      },
      silentLogger,
    );

    expect(() => {
      notice.assistantConnected(connected);
    }).not.toThrow();
    await vi.waitFor(() => {
      expect(error).toHaveBeenCalledWith(
        expect.objectContaining({ memberId: "ola" }),
        expect.any(String),
      );
    });
  });
});
