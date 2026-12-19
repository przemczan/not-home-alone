import { describe, expect, it } from "vitest";
import {
  FACEBOOK_ISSUER,
  GITHUB_ISSUER,
  GOOGLE_ISSUER,
  isInstancePath,
  isIssuerGiven,
  isIssuerOfProvider,
  issuerOfChange,
  issuerOfNewProvider,
  issuerRefusal,
  issuersOverlap,
  isSubjectScopedToClient,
  linkEmailOf,
  MICROSOFT_CONSUMERS_TENANT_ID,
  MICROSOFT_TENANT_ISSUER_TEMPLATE,
  microsoftAccountsOf,
  microsoftIssuerOf,
  microsoftTenantIssuer,
  ssoRedirectUri,
  withError,
} from "./sso.ts";

const TENANT = "11111111-1111-4111-8111-111111111111";
const TENANT_ISSUER = `https://login.microsoftonline.com/${TENANT}/v2.0`;
const PERSONAL_ISSUER = `https://login.microsoftonline.com/${MICROSOFT_CONSUMERS_TENANT_ID}/v2.0`;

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

describe("Microsoft's accounts and issuers", () => {
  it("gives each choice of accounts its issuer, and reads the choice back from it", () => {
    const choices = [
      [{ choice: "personal", tenantId: null }, PERSONAL_ISSUER],
      [{ choice: "personal-and-work-or-school", tenantId: null }, MICROSOFT_TENANT_ISSUER_TEMPLATE],
      [{ choice: "one-organisation", tenantId: TENANT }, TENANT_ISSUER],
    ] as const;
    for (const [accounts, issuer] of choices) {
      expect(microsoftIssuerOf(accounts)).toBe(issuer);
      expect(microsoftAccountsOf(issuer)).toEqual(accounts);
    }
    expect(microsoftTenantIssuer(TENANT)).toBe(TENANT_ISSUER);
    expect(() => microsoftIssuerOf({ choice: "one-organisation", tenantId: null })).toThrow(
      "One organisation needs its tenant ID",
    );
  });

  it("reads no accounts from another issuer", () => {
    expect(microsoftAccountsOf("https://accounts.google.com")).toBeNull();
    expect(microsoftAccountsOf("https://login.microsoftonline.com/common/v2.0")).toBeNull();
    expect(microsoftAccountsOf(`https://login.example.org/${TENANT}/v2.0`)).toBeNull();
  });
});

describe("issuerOfNewProvider", () => {
  it("is the kind's fixed issuer, a Microsoft provider's for its accounts, or the given one", () => {
    expect(issuerOfNewProvider("google", { issuer: "https://x.example.org" })).toBe(GOOGLE_ISSUER);
    expect(issuerOfNewProvider("github", {})).toBe(GITHUB_ISSUER);
    expect(issuerOfNewProvider("facebook", {})).toBe(FACEBOOK_ISSUER);
    expect(issuerOfNewProvider("microsoft", {})).toBe(PERSONAL_ISSUER);
    expect(
      issuerOfNewProvider("microsoft", {
        microsoftAccounts: { choice: "one-organisation", tenantId: TENANT },
      }),
    ).toBe(TENANT_ISSUER);
    expect(issuerOfNewProvider("oidc", { issuer: "https://id.example.org" })).toBe(
      "https://id.example.org",
    );
    expect(issuerOfNewProvider("oidc", {})).toBeUndefined();
  });
});

describe("issuerOfChange", () => {
  const microsoft = { kind: "microsoft", issuer: PERSONAL_ISSUER } as const;
  const oidc = { kind: "oidc", issuer: "https://id.example.org" } as const;

  it("follows a Microsoft provider's accounts, and a generic provider's issuer", () => {
    expect(
      issuerOfChange(microsoft, {
        microsoftAccounts: { choice: "personal-and-work-or-school", tenantId: null },
      }),
    ).toEqual({ issuer: MICROSOFT_TENANT_ISSUER_TEMPLATE });
    expect(issuerOfChange(microsoft, {})).toEqual({ issuer: PERSONAL_ISSUER });
    expect(issuerOfChange(oidc, { issuer: "https://new.example.org" })).toEqual({
      issuer: "https://new.example.org",
    });
  });

  it("refuses accounts of another kind and an issuer given to a kind that isn't generic", () => {
    expect(
      issuerOfChange(oidc, { microsoftAccounts: { choice: "personal", tenantId: null } }),
    ).toHaveProperty("refusal");
    expect(issuerOfChange(microsoft, { issuer: TENANT_ISSUER })).toHaveProperty("refusal");
    expect(
      issuerOfChange({ kind: "facebook", issuer: FACEBOOK_ISSUER }, { issuer: "https://x.org" }),
    ).toHaveProperty("refusal");
    expect(issuerOfChange(microsoft, { issuer: PERSONAL_ISSUER })).toEqual({
      issuer: PERSONAL_ISSUER,
    });
  });
});

describe("isIssuerOfProvider", () => {
  it("is the provider's own issuer, or a tenant's for a provider open to every tenant", () => {
    expect(isIssuerOfProvider("https://id.example.org", "https://id.example.org")).toBe(true);
    expect(isIssuerOfProvider(MICROSOFT_TENANT_ISSUER_TEMPLATE, TENANT_ISSUER)).toBe(true);
    expect(isIssuerOfProvider(MICROSOFT_TENANT_ISSUER_TEMPLATE, PERSONAL_ISSUER)).toBe(true);
  });

  it("is no other issuer", () => {
    expect(isIssuerOfProvider(PERSONAL_ISSUER, TENANT_ISSUER)).toBe(false);
    expect(isIssuerOfProvider("https://id.example.org", "https://evil.example.org")).toBe(false);
    expect(
      isIssuerOfProvider(
        MICROSOFT_TENANT_ISSUER_TEMPLATE,
        `https://login.example.org/${TENANT}/v2.0`,
      ),
    ).toBe(false);
    expect(
      isIssuerOfProvider(
        MICROSOFT_TENANT_ISSUER_TEMPLATE,
        "https://login.microsoftonline.com/common/v2.0",
      ),
    ).toBe(false);
  });
});

describe("issuersOverlap", () => {
  it("is the same issuer, or a provider open to every tenant beside another Microsoft one", () => {
    expect(issuersOverlap(GOOGLE_ISSUER, GOOGLE_ISSUER)).toBe(true);
    expect(issuersOverlap(MICROSOFT_TENANT_ISSUER_TEMPLATE, PERSONAL_ISSUER)).toBe(true);
    expect(issuersOverlap(TENANT_ISSUER, MICROSOFT_TENANT_ISSUER_TEMPLATE)).toBe(true);
  });

  it("is not two Microsoft tenants, nor a Microsoft provider beside another kind", () => {
    expect(issuersOverlap(PERSONAL_ISSUER, TENANT_ISSUER)).toBe(false);
    expect(issuersOverlap(MICROSOFT_TENANT_ISSUER_TEMPLATE, FACEBOOK_ISSUER)).toBe(false);
    expect(issuersOverlap(GOOGLE_ISSUER, GITHUB_ISSUER)).toBe(false);
  });
});

describe("kinds", () => {
  it("has the admin give a generic provider's issuer only", () => {
    expect(isIssuerGiven("oidc")).toBe(true);
    for (const kind of ["google", "github", "facebook", "microsoft"] as const) {
      expect(isIssuerGiven(kind)).toBe(false);
    }
  });

  it("scopes Facebook's and Microsoft's subjects to the client ID", () => {
    expect(isSubjectScopedToClient("facebook")).toBe(true);
    expect(isSubjectScopedToClient("microsoft")).toBe(true);
    for (const kind of ["google", "github", "oidc"] as const) {
      expect(isSubjectScopedToClient(kind)).toBe(false);
    }
  });
});

describe("linkEmailOf", () => {
  it("counts the email verified only as the protocol said, normalised", () => {
    expect(linkEmailOf({ email: "Ola@Example.org", emailVerified: true })).toEqual({
      email: "ola@example.org",
      emailVerified: true,
    });
    expect(linkEmailOf({ email: "ola@gmail.com" })).toEqual({
      email: "ola@gmail.com",
      emailVerified: false,
    });
    expect(linkEmailOf({ emailVerified: true })).toEqual({ email: null, emailVerified: false });
  });
});
