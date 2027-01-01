import { appServerAddressLink } from "@nothomealone/contracts";
import { isAndroid, isIos } from "./phone-browser.ts";

/**
 * The link that opens the mobile app with the address of the server at `page` filled in, or
 * undefined where the app can't be used: off a phone or tablet, and over http, as the app signs in
 * over https only.
 */
export function appLinkTo({
  protocol,
  host,
}: Pick<Location, "protocol" | "host">): string | undefined {
  if (protocol !== "https:" || !(isAndroid() || isIos())) return undefined;
  return appServerAddressLink(host);
}

/**
 * The link for the page the browser is on. Tests stand in for it, as jsdom's `location` can't be
 * stubbed.
 */
export const appLink = {
  toThisServer: (): string | undefined => appLinkTo(window.location),
};
