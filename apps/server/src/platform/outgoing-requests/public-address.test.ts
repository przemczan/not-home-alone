import { describe, expect, it } from "vitest";
import { FakeHostResolver } from "../../test-support/fake-host-resolver.ts";
import { isListedHostAddress, isPublicAddress, publicAddressesOf } from "./public-address.ts";

describe("isPublicAddress", () => {
  it.each([
    "0.0.0.0",
    "0.1.2.3",
    "10.0.0.1",
    "10.255.255.255",
    "100.64.0.1",
    "100.127.255.255",
    "127.0.0.1",
    "127.255.255.254",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.0.0.1",
    "192.0.2.1",
    "192.88.99.1",
    "192.168.1.1",
    "198.18.0.1",
    "198.19.255.255",
    "198.51.100.7",
    "203.0.113.9",
    "224.0.0.1",
    "239.255.255.255",
    "240.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "::ffff:192.168.1.1",
    "::ffff:7f00:1",
    "::ffff:a9fe:a9fe",
    "64:ff9b::a00:1",
    "64:ff9b::808:808",
    "64:ff9b:1::1",
    "100::1",
    "2001::1",
    "2001:db8::1",
    "2002:c000:204::1",
    "3fff::1",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "fe80::1%eth0",
    "fec0::1",
    "ff02::1",
    "::a00:1",
    "example.com",
    "",
  ])("refuses %j", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each([
    "1.1.1.1",
    "8.8.8.8",
    "93.184.215.14",
    "100.63.255.255",
    "100.128.0.0",
    "172.15.255.255",
    "172.32.0.0",
    "::ffff:8.8.8.8",
    "::ffff:808:808",
    "2606:4700:4700::1111",
    "2a00:1450:4001:80b::200e",
  ])("accepts %s", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });
});

describe("isListedHostAddress", () => {
  it.each([
    "169.254.169.254",
    "0.0.0.0",
    "224.0.0.251",
    "::",
    "fe80::1",
    "febf::1",
    "ff02::fb",
    "::ffff:169.254.169.254",
    "::ffff:a9fe:a9fe",
    "::ffff:0:0",
    "::ffff:224.0.0.1",
    "fd12:3456::1%eth0",
    "nas.local",
  ])("refuses %s", (address) => {
    expect(isListedHostAddress(address)).toBe(false);
  });

  it.each(["127.0.0.1", "192.168.1.5", "::1", "fd12:3456::1", "::ffff:10.0.0.1", "8.8.8.8"])(
    "accepts %s",
    (address) => {
      expect(isListedHostAddress(address)).toBe(true);
    },
  );
});

describe("publicAddressesOf", () => {
  const publicOne = { address: "8.8.8.8", family: 4 } as const;
  const publicTwo = { address: "2606:4700:4700::1111", family: 6 } as const;

  it("answers the addresses when all are public", async () => {
    const resolver = new FakeHostResolver();
    resolver.answer("push.example", [publicOne, publicTwo]);

    expect(await publicAddressesOf("push.example", resolver)).toEqual([publicOne, publicTwo]);
  });

  it("answers null when one of the addresses is private", async () => {
    const resolver = new FakeHostResolver();
    resolver.answer("push.example", [publicOne, { address: "10.0.0.5", family: 4 }]);

    expect(await publicAddressesOf("push.example", resolver)).toBeNull();
  });

  it("answers null when the host has no address", async () => {
    const resolver = new FakeHostResolver();
    resolver.answer("push.example", []);

    expect(await publicAddressesOf("push.example", resolver)).toBeNull();
  });

  it("answers null when the resolver rejects", async () => {
    const resolver = new FakeHostResolver();
    resolver.answer("push.example", new Error("ENOTFOUND"));

    expect(await publicAddressesOf("push.example", resolver)).toBeNull();
  });
});
