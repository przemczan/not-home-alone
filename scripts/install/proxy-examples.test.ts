import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deployFolder } from "./harness.ts";

const proxyFile = (name: string) => readFileSync(join(deployFolder, "proxy", name), "utf8");

/**
 * Credential Manager trusts the app with the instance's passkeys only when the server's
 * `/.well-known/assetlinks.json` reaches Android
 * (docs/mobile-app/decisions/0025-native-passkeys-on-android.md), so every proxy example must pass
 * that path through to the server, as it does every other path.
 */
describe("the proxy examples", () => {
  it.each(["Caddyfile.example", "caddy-site.caddyfile"])(
    "%s proxies every path to the server, /.well-known/ included",
    (name) => {
      const site = proxyFile(name);
      expect(site).toMatch(/^\treverse_proxy \S+ \{$/m);
      // A matcher in front of reverse_proxy, or a handler that answers itself, could keep a path back.
      expect(site).not.toMatch(/^\s*(handle|handle_path|route|respond|file_server|redir)\b/m);
      expect(site).not.toMatch(/^\s*reverse_proxy @/m);
    },
  );

  it("nginx.conf.example proxies every path to the server, /.well-known/ included", () => {
    const config = proxyFile("nginx.conf.example");
    const locations = [...config.matchAll(/^\s*location\s+(.+?)\s*\{/gm)].map((match) => match[1]);
    expect(locations).toEqual(["/"]);
    expect(config).toMatch(/location \/ \{\n\s+proxy_pass http:\/\/127\.0\.0\.1:8470;/);
  });
});
