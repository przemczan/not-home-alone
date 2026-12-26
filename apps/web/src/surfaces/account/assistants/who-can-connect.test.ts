import { expect, it } from "vitest";
import { whoCanConnect } from "./who-can-connect.ts";

it.each([
  ["http://home.example.org/mcp", "nobody"],
  ["https://home.example.org/mcp", "perhaps-all"],
  ["https://203.0.113.7/mcp", "perhaps-all"],
  ["https://home.example.org:8443/mcp", "other-port"],
  ["https://nas/mcp", "home-only"],
  ["https://nas.local/mcp", "home-only"],
  ["https://192.168.1.20/mcp", "home-only"],
  ["https://172.32.0.1/mcp", "perhaps-all"],
  ["https://[fd00::1]/mcp", "home-only"],
  ["https://nas.tail1234.ts.net/mcp", "tailnet"],
  ["https://100.101.102.103/mcp", "tailnet"],
])("%s: %s", (address, expected) => {
  const who = whoCanConnect(address);
  expect(who.kind === "apps-on-a-computer" ? who.reason : who.kind).toBe(expected);
});
