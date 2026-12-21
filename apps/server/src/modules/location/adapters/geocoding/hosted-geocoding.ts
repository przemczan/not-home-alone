import { AddressSearchUnavailable } from "../../domain/errors.ts";
import type { Fetch } from "../pmtiles/http-range-source.ts";

/**
 * A hosted search is waited on while a member types: past this the search answers
 * `address-search-unavailable`, and the next letters typed ask again.
 */
const TIMEOUT_MS = 5_000;

export interface HostedGeocodingOptions {
  readonly userAgent: string;
  readonly fetch?: Fetch;
}

/**
 * The provider's answer to one GET, as JSON. The URL holds the family's key, so neither it nor the
 * words typed go into the error. Throws AddressSearchUnavailable when it can't be reached, refuses
 * or answers something else than JSON.
 */
export async function getJson(
  provider: string,
  url: URL,
  options: HostedGeocodingOptions,
): Promise<unknown> {
  const fetching = options.fetch ?? ((input, init) => fetch(input, init));
  try {
    const response = await fetching(url, {
      headers: { "User-Agent": options.userAgent, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`HTTP ${String(response.status)}`);
    }
    return await response.json();
  } catch (error) {
    throw new AddressSearchUnavailable(
      `${provider}'s search can't be reached: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

export function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function textOf(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** A GeoJSON point's `[longitude, latitude]`, when both are in range. */
export function positionOf(
  coordinates: unknown,
): { readonly latitude: number; readonly longitude: number } | undefined {
  if (!Array.isArray(coordinates)) return undefined;
  const [longitude, latitude] = coordinates as unknown[];
  if (typeof latitude !== "number" || typeof longitude !== "number") return undefined;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  return { latitude, longitude };
}

/** The features of a GeoJSON FeatureCollection; none for anything else. */
export function featuresOf(body: unknown): readonly Readonly<Record<string, unknown>>[] {
  if (!isRecord(body) || !Array.isArray(body["features"])) return [];
  return body["features"].filter(isRecord);
}
