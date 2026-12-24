import { z } from "zod";

/** How many results one page of a search holds, in every module. */
export const SEARCH_PAGE_SIZE = 50;
/** The longest text a member searches for, trimmed. */
export const SEARCH_QUERY_MAX_LENGTH = 100;

export const searchQuerySchema = z
  .string()
  .trim()
  .min(1)
  .max(SEARCH_QUERY_MAX_LENGTH)
  .describe(
    "What to find, 1 to 100 characters once trimmed: each word is the start of a word of the text, without case or accents. One with no letter or digit finds nothing.",
  );

export const searchCursorSchema = z
  .string()
  .max(300)
  .describe("Where the page starts, from `nextCursor`.");

/** What every page of a search carries besides its results. */
export const searchPageFields = {
  total: z.int().min(0).describe("How many results there are in all, on every page together."),
  nextCursor: z
    .string()
    .nullable()
    .describe("Pass as `cursor` for the next page; null when this is the last."),
};
