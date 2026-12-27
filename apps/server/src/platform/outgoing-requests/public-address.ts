import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

/** An address a host name resolves to. */
export interface ResolvedAddress {
  readonly address: string;
  readonly family: 4 | 6;
}

/** Resolves a host name to its addresses; the server's asks the system, tests stub it. */
export interface HostResolver {
  /** Every address of `hostname`; rejects when it has none. An IP address resolves to itself. */
  resolve(hostname: string): Promise<readonly ResolvedAddress[]>;
}

/** The URL's host as a resolver takes it: an IPv6 address without its brackets. */
export function hostnameOf(url: URL): string {
  return url.hostname.replace(/^\[(.*)\]$/, "$1");
}

/** The system's resolver, as a connection would use it. */
export const systemHostResolver: HostResolver = {
  async resolve(hostname) {
    const found = await lookup(hostname, { all: true });
    return found.map(({ address, family }) => ({ address, family: family === 6 ? 6 : 4 }));
  },
};

/**
 * Ranges the server sends no request to at an address a member gave, so they can't aim it inside a
 * network (docs/notifications/decisions/0008-mobile-app-push.md,
 * docs/calendar/decisions/0014-outside-calendars.md): IANA's special-purpose ranges.
 */
const refusedIpv4: readonly (readonly [string, number])[] = [
  ["0.0.0.0", 8], // "this network", 0.0.0.0 included
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.88.99.0", 24], // 6to4 relay anycast
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, the broadcast address included
];

const refusedIpv6: readonly (readonly [string, number])[] = [
  ["::", 96], // unspecified, loopback and the deprecated IPv4-compatible form
  ["64:ff9b::", 96], // NAT64
  ["64:ff9b:1::", 48], // local NAT64
  ["100::", 64], // discard
  ["2001::", 23], // IETF protocol assignments, Teredo included
  ["2001:db8::", 32], // documentation
  ["2002::", 16], // 6to4
  ["3fff::", 20], // documentation
  ["fc00::", 7], // unique-local
  ["fe80::", 10], // link-local
  ["fec0::", 10], // site-local, deprecated
  ["ff00::", 8], // multicast
];

const refusedAddresses = new BlockList();
for (const [network, prefix] of refusedIpv4) refusedAddresses.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of refusedIpv6) refusedAddresses.addSubnet(network, prefix, "ipv6");

/**
 * Ranges refused even for a home network host an admin listed: no home server is at one, while a
 * cloud's metadata service, which gives out credentials, is link-local.
 */
const neverListed = new BlockList();
neverListed.addSubnet("0.0.0.0", 8, "ipv4"); // unspecified
neverListed.addSubnet("169.254.0.0", 16, "ipv4"); // link-local
neverListed.addSubnet("224.0.0.0", 4, "ipv4"); // multicast
neverListed.addAddress("::", "ipv6"); // unspecified
neverListed.addSubnet("fe80::", 10, "ipv6"); // link-local
neverListed.addSubnet("ff00::", 8, "ipv6"); // multicast

/** Where a home network's devices are; 100.64.0.0/10 is also a private overlay's, as Tailscale's. */
const homeNetwork = new BlockList();
homeNetwork.addSubnet("10.0.0.0", 8, "ipv4");
homeNetwork.addSubnet("100.64.0.0", 10, "ipv4");
homeNetwork.addSubnet("172.16.0.0", 12, "ipv4");
homeNetwork.addSubnet("192.168.0.0", 16, "ipv4");
homeNetwork.addSubnet("fc00::", 7, "ipv6");

const loopback = new BlockList();
loopback.addSubnet("127.0.0.0", 8, "ipv4");
loopback.addAddress("::1", "ipv6");

/** IPv6's global unicast range; anything else is unassigned or special. */
const globalUnicast = new BlockList();
globalUnicast.addSubnet("2000::", 3, "ipv6");

const IPV6_BYTES = 16;
/** The first ten bytes of an IPv4-mapped IPv6 address are zero, the next two 0xff. */
const MAPPED_PREFIX_BYTES = 12;

/** Whether `address` is a public IPv4 or IPv6 address; never true of a host name. */
export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !refusedAddresses.check(address, "ipv4");
    case 6:
      return isPublicIpv6(address);
    default:
      return false;
  }
}

/**
 * Whether a home network host an admin listed may be at `address`: a public, private or loopback
 * one, but never a link-local, unspecified or multicast one.
 */
export function isListedHostAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !neverListed.check(address, "ipv4");
    case 6: {
      if (address.includes("%")) return false;
      const mapped = mappedIpv4(address);
      return mapped === null ? !neverListed.check(address, "ipv6") : isListedHostAddress(mapped);
    }
    default:
      return false;
  }
}

/** Whether `address` is one of a home network's private addresses; never true of a loopback one. */
export function isHomeNetworkAddress(address: string): boolean {
  return isIn(homeNetwork, address);
}

/** Whether `address` is the server's own machine. */
export function isLoopbackAddress(address: string): boolean {
  return isIn(loopback, address);
}

/** Whether the list has the address, an IPv4-mapped IPv6 one read as its IPv4 address. */
function isIn(list: BlockList, address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return list.check(address, "ipv4");
    case 6: {
      if (address.includes("%")) return false;
      const mapped = mappedIpv4(address);
      return mapped === null ? list.check(address, "ipv6") : list.check(mapped, "ipv4");
    }
    default:
      return false;
  }
}

function isPublicIpv6(address: string): boolean {
  // A zone names an interface of this server, which only a link-local address has.
  if (address.includes("%")) return false;
  const mapped = mappedIpv4(address);
  if (mapped !== null) return isPublicAddress(mapped);
  return globalUnicast.check(address, "ipv6") && !refusedAddresses.check(address, "ipv6");
}

/** The IPv4 address inside an IPv4-mapped IPv6 one (`::ffff:a.b.c.d`), else null. */
function mappedIpv4(address: string): string | null {
  const bytes = ipv6Bytes(address);
  const isMapped = bytes
    .subarray(0, MAPPED_PREFIX_BYTES)
    .every((byte, index) => byte === (index < 10 ? 0 : 0xff));
  return isMapped ? Array.from(bytes.subarray(MAPPED_PREFIX_BYTES)).join(".") : null;
}

/** The 16 bytes of a valid IPv6 address, in any of its written forms. */
function ipv6Bytes(address: string): Uint8Array {
  const bytes = new Uint8Array(IPV6_BYTES);
  let groupsText = address;
  let groupCount = IPV6_BYTES / 2;
  // A trailing dotted quad, as in `::ffff:10.0.0.1`, is the last four bytes.
  if (address.includes(".")) {
    const lastColon = address.lastIndexOf(":");
    address
      .slice(lastColon + 1)
      .split(".")
      .forEach((part, index) => {
        bytes[MAPPED_PREFIX_BYTES + index] = Number(part);
      });
    groupsText = address.slice(0, lastColon + 1).replace(/(?<!:):$/, "");
    groupCount -= 2;
  }
  const [head = "", tail] = groupsText.split("::");
  const headGroups = head === "" ? [] : head.split(":");
  const tailGroups = tail === undefined || tail === "" ? [] : tail.split(":");
  const groups = [
    ...headGroups,
    ...Array<string>(groupCount - headGroups.length - tailGroups.length).fill("0"),
    ...tailGroups,
  ];
  groups.forEach((group, index) => {
    const value = Number.parseInt(group, 16);
    bytes[index * 2] = value >> 8;
    bytes[index * 2 + 1] = value & 0xff;
  });
  return bytes;
}

/** One address or more, as a request needs at least one to connect to. */
export type ResolvedAddresses = readonly [ResolvedAddress, ...ResolvedAddress[]];

/** The addresses `hostname` resolves to, unchecked; null when it has none or can't be resolved. */
export async function addressesOf(
  hostname: string,
  resolver: HostResolver,
): Promise<ResolvedAddresses | null> {
  // An IP address is its own and only address, as a connection to it would use.
  const family = isIP(hostname);
  if (family !== 0) return [{ address: hostname, family: family === 6 ? 6 : 4 }];
  try {
    const [first, ...others] = await resolver.resolve(hostname);
    return first === undefined ? null : [first, ...others];
  } catch {
    return null;
  }
}

/**
 * The addresses `hostname` resolves to when every one is public; null when any isn't, when it
 * resolves to none, or when it can't be resolved.
 */
export async function publicAddressesOf(
  hostname: string,
  resolver: HostResolver,
): Promise<ResolvedAddresses | null> {
  const addresses = await addressesOf(hostname, resolver);
  return addresses?.every(({ address }) => isPublicAddress(address)) === true ? addresses : null;
}
