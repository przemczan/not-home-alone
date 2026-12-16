import { describe, expect, it } from "vitest";
import { topicOf } from "./push-topic.ts";

describe("topicOf", () => {
  it("hashes a tag to a fixed value", () => {
    // From: printf '%s' 'chat:abc' | openssl dgst -sha256 -binary | head -c 24 | base64 | tr '+/' '-_' | tr -d '='
    expect(topicOf("chat:abc")).toBe("IQahAKVAo8iFUzawT2En86_Erx5f8_xw");
  });

  it.each(["chat:abc", "", "x", "chat:" + "a".repeat(5000), "chat:żółć-日本語-🙂"])(
    "is 32 base64url characters for the tag %#",
    (tag) => {
      expect(topicOf(tag)).toMatch(/^[A-Za-z0-9_-]{32}$/u);
    },
  );

  it("is the same for the same tag and differs between tags", () => {
    expect(topicOf("chat:a")).toBe(topicOf("chat:a"));
    expect(topicOf("chat:a")).not.toBe(topicOf("chat:b"));
  });
});
