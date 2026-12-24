import { hostnameOf } from "./public-address.ts";

/** The ports a host listed without one may be fetched at: those of https and http. */
const DEFAULT_PORTS: readonly number[] = [443, 80];
const MAX_PORT = 65_535;

/** A host inside the home network that an admin lets the server fetch files from. */
export interface HomeNetworkHost {
  /** As {@link comparableHostname} writes it. */
  readonly hostname: string;
  /** The only port allowed; undefined for the default ports of https and http. */
  readonly port: number | undefined;
}

/** A URL's host in one form, to compare: lower-case, no trailing dot, no brackets around IPv6. */
export function comparableHostname(url: URL): string {
  return hostnameOf(url).toLowerCase().replace(/\.$/, "");
}

/**
 * The host an entry such as `nas.local`, `192.168.1.5:5232` or `[fd00::5]:5232` names, or undefined
 * when it is anything else, such as a URL or a wildcard.
 */
export function parseHomeNetworkHost(entry: string): HomeNetworkHost | undefined {
  const parts = /^(\[[\da-f:.]+\]|[^\s:/\\?#@*%[\]]+)(?::(\d{1,5}))?$/i.exec(entry);
  if (parts === null) return undefined;
  const [, host = "", portText] = parts;
  const port = portText === undefined ? undefined : Number(portText);
  if (port !== undefined && (port < 1 || port > MAX_PORT)) return undefined;
  // Read as a link's host is, so both have the same form, such as an IPv6 address's shortest one.
  if (!URL.canParse(`http://${host}/`)) return undefined;
  const hostname = comparableHostname(new URL(`http://${host}/`));
  return hostname === "" ? undefined : { hostname, port };
}

/** Whether an admin listed the URL's host for the URL's port. */
export function isHomeNetworkUrl(url: URL, hosts: readonly HomeNetworkHost[]): boolean {
  const hostname = comparableHostname(url);
  const defaultPort = url.protocol === "https:" ? 443 : 80;
  const port = url.port === "" ? defaultPort : Number(url.port);
  return hosts.some(
    (host) =>
      host.hostname === hostname &&
      (host.port === undefined ? DEFAULT_PORTS.includes(port) : host.port === port),
  );
}
