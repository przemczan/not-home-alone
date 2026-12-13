import type { Series } from "../domain/series.ts";

/**
 * The family's recurring task series; every call names the family it reads or changes, and an id
 * of another family is never found. Who sees a series is who sees its copies.
 */
export interface SeriesRepository {
  find(familyId: string, seriesId: string): Series | undefined;
  add(series: Series): void;
  /** Saves every field of the series as it is now. */
  update(series: Series): void;
  /** Deletes the series, leaving the copies still pointing at it as tasks that don't repeat. */
  delete(familyId: string, seriesId: string): void;
}
