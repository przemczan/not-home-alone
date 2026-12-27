import { expect, it } from "vitest";
import { isSignedWith } from "./stand-ins.ts";

it("takes the Standard Webhooks example, but not changed, late or with another secret", () => {
  const secret = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
  const webhook = {
    id: "msg_p5jXN8AQM9LWM0D4loKWxJek",
    timestamp: "1614265330",
    signatures: "v1,bm9uZSBvZiBvdXJz v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=",
    body: '{"test": 2432232314}',
  };
  const now = new Date(1614265330 * 1000);

  expect(isSignedWith(secret, webhook, now)).toBe(true);
  expect(isSignedWith(secret, { ...webhook, body: '{"test": 1}' }, now)).toBe(false);
  expect(isSignedWith("whsec_b3RoZXI=", webhook, now)).toBe(false);
  expect(isSignedWith(secret, webhook, new Date(now.getTime() + 6 * 60_000))).toBe(false);
});
