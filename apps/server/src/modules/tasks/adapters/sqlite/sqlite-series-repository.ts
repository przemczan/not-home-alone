import { and, eq } from "drizzle-orm";
import type { Db } from "../../../../platform/database/open.ts";
import type { RepeatRule } from "../../domain/recurrence.ts";
import type { Repeat, RepeatEnd, Series } from "../../domain/series.ts";
import type { SeriesRepository } from "../../ports/series-repository.ts";
import { tasks, taskSeries } from "./schema.ts";

type SeriesRow = typeof taskSeries.$inferSelect;

/** Every query filters by `family_id`, so no call reads or changes another family's rows. */
export class SqliteSeriesRepository implements SeriesRepository {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  find(familyId: string, seriesId: string): Series | undefined {
    const row = this.#db
      .select()
      .from(taskSeries)
      .where(and(eq(taskSeries.familyId, familyId), eq(taskSeries.id, seriesId)))
      .get();
    return row === undefined ? undefined : toSeries(row);
  }

  add(series: Series): void {
    this.#db.insert(taskSeries).values(toSeriesRow(series)).run();
  }

  update(series: Series): void {
    const { id: _id, familyId: _familyId, createdAt: _createdAt, ...fields } = toSeriesRow(series);
    this.#db
      .update(taskSeries)
      .set(fields)
      .where(and(eq(taskSeries.familyId, series.familyId), eq(taskSeries.id, series.id)))
      .run();
  }

  delete(familyId: string, seriesId: string): void {
    this.#db
      .update(tasks)
      .set({ seriesId: null })
      .where(and(eq(tasks.familyId, familyId), eq(tasks.seriesId, seriesId)))
      .run();
    this.#db
      .delete(taskSeries)
      .where(and(eq(taskSeries.familyId, familyId), eq(taskSeries.id, seriesId)))
      .run();
  }
}

/** A stored series' rule and end; the table's CHECKs keep each unit's and end's fields set. */
export function repeatOf(row: SeriesRow): Repeat {
  return { ...ruleOf(row), ends: endOf(row) };
}

function toSeries(row: SeriesRow): Series {
  return {
    id: row.id,
    familyId: row.familyId,
    ownerId: row.ownerId,
    repeat: repeatOf(row),
    anchorDate: row.anchorDate,
    copiesMade: row.copiesMade,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function ruleOf(row: SeriesRow): RepeatRule {
  const { unit, interval } = row;
  switch (unit) {
    case "day":
    case "year":
      return { unit, interval };
    case "week":
      return { unit, interval, weekdays: weekdaysOf(required(row.weekdays, "weekdays")) };
  }
  return { unit, interval, dayOfMonth: required(row.dayOfMonth, "day of the month") };
}

function endOf(row: SeriesRow): RepeatEnd {
  switch (row.endKind) {
    case "never":
      return { kind: "never" };
    case "on":
      return { kind: "on", date: required(row.endDate, "end date") };
  }
  return { kind: "after", times: required(row.endCount, "end count") };
}

function toSeriesRow(series: Series): SeriesRow {
  const { repeat } = series;
  const { ends } = repeat;
  return {
    id: series.id,
    familyId: series.familyId,
    ownerId: series.ownerId,
    unit: repeat.unit,
    interval: repeat.interval,
    weekdays: repeat.unit === "week" ? weekdayMask(repeat.weekdays) : null,
    dayOfMonth: repeat.unit === "month" ? repeat.dayOfMonth : null,
    anchorDate: series.anchorDate,
    endKind: ends.kind,
    endDate: ends.kind === "on" ? ends.date : null,
    endCount: ends.kind === "after" ? ends.times : null,
    copiesMade: series.copiesMade,
    createdAt: series.createdAt,
    updatedAt: series.updatedAt,
  };
}

/** Bit 0 is Monday, 1, to bit 6 Sunday, 7. */
function weekdayMask(weekdays: readonly number[]): number {
  return weekdays.reduce((mask, day) => mask | (1 << (day - 1)), 0);
}

function weekdaysOf(mask: number): number[] {
  return [1, 2, 3, 4, 5, 6, 7].filter((day) => (mask & (1 << (day - 1))) !== 0);
}

/** A column the table's CHECK keeps set for the row's unit or end; null fails loudly. */
function required<Value>(value: Value | null, what: string): Value {
  if (value === null) throw new Error(`A task series has no ${what}`);
  return value;
}
