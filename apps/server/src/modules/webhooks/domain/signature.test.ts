import { expect, it } from "vitest";
import { signatureHeader } from "./signature.ts";

it("signs as the Standard Webhooks example does, once for each secret", () => {
  const secret = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
  const signature = "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=";
  const parts = {
    id: "msg_p5jXN8AQM9LWM0D4loKWxJek",
    timestamp: 1614265330,
    body: '{"test": 2432232314}',
  };

  expect(signatureHeader([secret], parts)).toBe(signature);
  expect(signatureHeader([secret, secret], parts)).toBe(`${signature} ${signature}`);
});
