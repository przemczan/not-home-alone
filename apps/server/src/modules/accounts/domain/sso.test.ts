import { describe, expect, it } from "vitest";
import { isInstancePath, issuerRefusal, ssoRedirectUri, withError } from "./sso.ts";

describe("issuerRefusal", () => {
  const outside = { allowLoopbackHttp: true };
  const production = { allowLoopbackHttp: false };

  it("accepts an https:// issuer, with a path", () => {
    expect(issuerRefusal("https://id.example.org", production)).toBeNull();
    expect(issuerRefusal("https://id.example.org/realms/family", production)).toBeNull();
  });

  it("refuses a query, a fragment, credentials and any other scheme", () => {
    expect(issuerRefusal("https://id.example.org/?tenant=1", outside)).not.toBeNull();
    expect(issuerRefusal("https://id.example.org/#x", outside)).not.toBeNull();
    expect(issuerRefusal("https://id.example.org?", outside)).not.toBeNull();
    expect(issuerRefusal("https://user:pw@id.example.org", outside)).not.toBeNull();
    expect(issuerRefusal("ftp://id.example.org", outside)).not.toBeNull();
    expect(issuerRefusal("not a url", outside)).not.toBeNull();
  });

  it("allows a loopback http:// issuer outside production only", () => {
    for (const issuer of [
      "http://127.0.0.1:9400",
      "http://localhost:9400/x",
      "http://[::1]:9400",
    ]) {
      expect(issuerRefusal(issuer, outside)).toBeNull();
      expect(issuerRefusal(issuer, production)).not.toBeNull();
    }
    expect(issuerRefusal("http://id.example.org", outside)).not.toBeNull();
    expect(issuerRefusal("http://127.0.0.2", outside)).not.toBeNull();
  });
});

describe("isInstancePath", () => {
  it("accepts a path on this instance, with its query", () => {
    expect(isInstancePath("/")).toBe(true);
    expect(isInstancePath("/settings/sign-in?tab=1#top")).toBe(true);
  });

  it("refuses anything that could leave the instance", () => {
    for (const path of [
      "//evil.example",
      "/\\evil.example",
      "https://evil.example/",
      "evil",
      "/ /evil.example",
      "/\t/evil.example",
      "",
    ]) {
      expect(isInstancePath(path), path).toBe(false);
    }
  });
});

describe("withError", () => {
  it("adds the error to the path's own query", () => {
    expect(withError("/sign-in", "sign-in-failed")).toBe("/sign-in?error=sign-in-failed");
    expect(withError("/settings?tab=1", "not-linked")).toBe("/settings?tab=1&error=not-linked");
    expect(withError("/settings?error=old", "not-linked")).toBe("/settings?error=not-linked");
  });
});

describe("ssoRedirectUri", () => {
  it("is the provider's callback on the instance's origin", () => {
    expect(ssoRedirectUri("https://home.example.org", "p1")).toBe(
      "https://home.example.org/api/v1/sso/p1/callback",
    );
  });
});
