/**
 * Address search for adding a place (docs/location/places.md#address-search): how names and the
 * words typed are compared, what kind a result is, and which results come first. Nothing about a
 * search is stored.
 */

/** What a result is, as the contract names it. */
export type AddressKind =
  | "address"
  | "street"
  | "area"
  | "school"
  | "nursery-school"
  | "sport"
  | "swimming-pool"
  | "shop"
  | "place";

/** One address, street, area or named place found. */
export interface FoundAddress {
  readonly name: string;
  /** The district and town, such as `Śródmieście, Warszawa`; null when unknown. */
  readonly area: string | null;
  readonly kind: AddressKind;
  readonly latitude: number;
  readonly longitude: number;
}

/** The most results one search gives, as the contract allows. */
export const ADDRESS_RESULTS_MAX = 20;

/**
 * The name or the words typed as they are compared: lower case, without accents, with `ł` as `l`
 * (NFD doesn't take it apart), every run of other characters one space. So "Puławska" and
 * "pulawska" read the same.
 */
export function normalisedName(text: string): string {
  return text
    .toLocaleLowerCase("und")
    .replaceAll("ł", "l")
    .replaceAll("ø", "o")
    .replaceAll("đ", "d")
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The words of a normalised name or query. */
export function wordsOf(normalised: string): readonly string[] {
  return normalised === "" ? [] : normalised.split(" ");
}

/** Whether the words typed name a house number: one of them starts with a digit. */
export function asksForHouseNumber(queryWords: readonly string[]): boolean {
  return queryWords.some((word) => /^\p{N}/u.test(word));
}

/**
 * Whether the name matches the words typed: each word is the start of a word of the name, so
 * "pulawska 1" finds "Puławska 12" and "Puławska 1a" but not "Puławska 21".
 */
export function nameMatches(normalised: string, queryWords: readonly string[]): boolean {
  if (queryWords.length === 0) return false;
  const nameWords = wordsOf(normalised);
  return queryWords.every((query) => nameWords.some((word) => word.startsWith(query)));
}

/** The order kinds come in when names match as well: an address, a street, an area, a place. */
const KIND_ORDER: Readonly<Record<AddressKind, number>> = {
  address: 0,
  street: 1,
  area: 2,
  school: 3,
  "nursery-school": 3,
  sport: 3,
  "swimming-pool": 3,
  shop: 3,
  place: 3,
};

/**
 * The results that match the query, best first: the name exactly as typed, then one starting with
 * it, then one matching by its name alone, then by kind (address, street, area, named place), then
 * the shorter name; at most `limit`. Once a word typed matches the name, the others may match the
 * area, so "polna 5 piaseczno" finds Polna 5 in Piaseczno among a country's many Polna streets,
 * while "piaseczno" alone doesn't find every street in it.
 */
export function bestMatches(
  found: readonly FoundAddress[],
  query: string,
  limit = ADDRESS_RESULTS_MAX,
): readonly FoundAddress[] {
  const typed = normalisedName(query);
  const queryWords = wordsOf(typed);
  return found
    .map((each) => ({ each, name: normalisedName(each.name) }))
    .filter(
      ({ each, name }) =>
        queryWords.some((word) => nameMatches(name, [word])) &&
        nameMatches(`${name} ${normalisedName(each.area ?? "")}`.trim(), queryWords),
    )
    .map(({ each, name }) => ({
      each,
      name,
      score:
        name === typed ? 0 : name.startsWith(typed) ? 1 : nameMatches(name, queryWords) ? 2 : 3,
    }))
    .toSorted(
      (a, b) =>
        a.score - b.score ||
        KIND_ORDER[a.each.kind] - KIND_ORDER[b.each.kind] ||
        a.name.length - b.name.length ||
        a.name.localeCompare(b.name),
    )
    .slice(0, limit)
    .map(({ each }) => each);
}

/**
 * The kind of a named place by the words its source tags it with: a Protomaps `pois` kind, such as
 * `swimming_pool`, or a hosted provider's category. Anything else named is a place.
 */
export function kindOfNamedPlace(tags: readonly string[]): AddressKind {
  for (const tag of tags) {
    const kind = NAMED_PLACE_KINDS.get(tag.toLowerCase());
    if (kind !== undefined) return kind;
  }
  return "place";
}

const NAMED_PLACE_KINDS: ReadonlyMap<string, AddressKind> = new Map([
  ["kindergarten", "nursery-school"],
  ["childcare", "nursery-school"],
  ["nursery", "nursery-school"],
  ["school", "school"],
  ["education", "school"],
  ["swimming_pool", "swimming-pool"],
  ["water_park", "swimming-pool"],
  ["sports_centre", "sport"],
  ["pitch", "sport"],
  ["stadium", "sport"],
  ["fitness_centre", "sport"],
  ["sports", "sport"],
  ["sport", "sport"],
  ["shop", "shop"],
  ["supermarket", "shop"],
  ["retail", "shop"],
  ["convenience", "shop"],
  ["mall", "shop"],
  ["department_store", "shop"],
  ["marketplace", "shop"],
  ["bakery", "shop"],
  ["books", "shop"],
  ["clothes", "shop"],
  ["electronics", "shop"],
  ["beauty", "shop"],
]);

/**
 * "Śródmieście, Warszawa" from a district and a town, either missing; null for neither. A part that
 * is the result's own name is left out, so a town isn't said to be in itself.
 */
export function areaOf(
  parts: readonly (string | null | undefined)[],
  ownName?: string,
): string | null {
  const named = parts.filter(
    (part): part is string => typeof part === "string" && part !== "" && part !== ownName,
  );
  const distinct = named.filter((part, index) => named.indexOf(part) === index);
  return distinct.length === 0 ? null : distinct.join(", ");
}
