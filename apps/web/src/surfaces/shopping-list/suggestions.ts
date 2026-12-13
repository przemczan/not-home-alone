import type { ShoppingSuggestion } from "@nothomealone/contracts";

/** How many suggestions the add field shows at most. */
export const SUGGESTIONS_SHOWN = 8;

/** A name as names are matched: trimmed, in one Unicode form, whatever the case. */
export function normaliseName(name: string): string {
  return name.trim().normalize("NFC").toLowerCase();
}

/**
 * What the add field suggests for the text typed: the favourites while it is empty, else the
 * suggestions whose name holds the text. Either way in the server's ranking, at most a few.
 */
export function suggestionsFor(
  suggestions: readonly ShoppingSuggestion[],
  text: string,
): ShoppingSuggestion[] {
  const typed = normaliseName(text);
  return suggestions
    .filter((suggestion) =>
      typed === "" ? suggestion.favourite : normaliseName(suggestion.name).includes(typed),
    )
    .slice(0, SUGGESTIONS_SHOWN);
}

/** The family's favourite of this name, if it starred one. */
export function favouriteNamed(
  suggestions: readonly ShoppingSuggestion[],
  name: string,
): ShoppingSuggestion | undefined {
  const wanted = normaliseName(name);
  return suggestions.find(
    (suggestion) => suggestion.favourite && normaliseName(suggestion.name) === wanted,
  );
}
