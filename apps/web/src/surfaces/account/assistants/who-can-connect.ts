/**
 * Which assistants the server's address rules out, as far as the address alone tells. Claude on the
 * web, in the desktop app and on the phone calls the server from the internet, over https:// on port
 * 443; an app on a computer needs https:// only (docs/integrations/assistants.md#what-it-needs).
 */
export type WhoCanConnect =
  /** Plain http://, over which no assistant signs in. */
  | { readonly kind: "nobody" }
  /** Only an app on a computer that reaches the server; `reason` is what keeps Claude's cloud out. */
  | {
      readonly kind: "apps-on-a-computer";
      readonly reason: "home-only" | "tailnet" | "other-port";
      readonly host: string;
      readonly port: string;
    }
  /** Nothing in the address rules any out, though the internet may still not reach the server. */
  | { readonly kind: "perhaps-all" };

/** Names that only a home network resolves (RFC 6762, 8375 and 9476, and what routers give out). */
const homeSuffixes = [".local", ".lan", ".home", ".home.arpa", ".internal", ".localhost"];

export function whoCanConnect(address: string): WhoCanConnect {
  const { protocol, hostname, port } = new URL(address);
  if (protocol !== "https:") return { kind: "nobody" };
  const reason = isTailnet(hostname)
    ? "tailnet"
    : isHomeOnly(hostname)
      ? "home-only"
      : port === ""
        ? undefined
        : "other-port";
  return reason === undefined
    ? { kind: "perhaps-all" }
    : { kind: "apps-on-a-computer", reason, host: hostname, port };
}

function isTailnet(hostname: string): boolean {
  if (hostname.endsWith(".ts.net")) return true;
  const [first = 0, second = 0] = ipv4Parts(hostname) ?? [];
  // The range Tailscale gives its devices, which is never on the internet (RFC 6598).
  return first === 100 && second >= 64 && second <= 127;
}

function isHomeOnly(hostname: string): boolean {
  if (hostname.startsWith("[")) return /^\[(?:::1\]|f[cd]|fe[89ab])/.test(hostname);
  const parts = ipv4Parts(hostname);
  if (parts !== undefined) {
    const [first = 0, second = 0] = parts;
    return (
      first === 10 ||
      first === 127 ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168) ||
      (first === 169 && second === 254)
    );
  }
  return !hostname.includes(".") || homeSuffixes.some((suffix) => hostname.endsWith(suffix));
}

/** The numbers of an IPv4 address, which `URL` always writes as four decimal ones. */
function ipv4Parts(hostname: string): readonly number[] | undefined {
  return /^\d+\.\d+\.\d+\.\d+$/.test(hostname) ? hostname.split(".").map(Number) : undefined;
}
