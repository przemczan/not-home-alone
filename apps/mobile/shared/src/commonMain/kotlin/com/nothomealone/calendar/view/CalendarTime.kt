package com.nothomealone.calendar.view

import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlinx.datetime.atTime
import kotlinx.datetime.format.char
import kotlinx.datetime.plus
import kotlinx.datetime.toInstant
import kotlinx.datetime.toLocalDateTime
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

/*
 * The calendar's days and times, as the web's time.ts. A timed event is a moment, shown on the wall clock of the
 * zone the screen shows times in; an all-day event is dates, the same everywhere (docs/calendar/spec.md › Time
 * zones). Wall clocks are [LocalDateTime]s, never read through the device's own zone by accident. Formatting is
 * the screens' own, in the app's language.
 */

/** The zone the device's clock is in. */
fun deviceTimeZone(): TimeZone = TimeZone.currentSystemDefault()

/** The wall clock in [zone] at [instant]. */
fun wallClockIn(
    instant: Instant,
    zone: TimeZone,
): LocalDateTime = instant.toLocalDateTime(zone)

/** The day it is in [zone] at [instant]. */
fun dayIn(
    instant: Instant,
    zone: TimeZone,
): LocalDate = wallClockIn(instant, zone).date

/**
 * The moment the wall clock in [zone] shows [clock]. A time the clock skips, as it springs forward, lands just
 * after the gap; a time it shows twice, as it falls back, is the earlier of the two.
 */
fun instantAt(
    clock: LocalDateTime,
    zone: TimeZone,
): Instant = clock.toInstant(zone)

/** The wall clock [minutes] minutes after [clock] on that same clock, whatever any zone's changes of time. */
fun wallClockPlus(
    clock: LocalDateTime,
    minutes: Long,
): LocalDateTime = clock.toInstant(TimeZone.UTC).plus(minutes.minutes).toLocalDateTime(TimeZone.UTC)

/** Whole minutes from [from] to [to] on one wall clock; negative when [to] is earlier. */
fun wallMinutesBetween(
    from: LocalDateTime,
    to: LocalDateTime,
): Long = (to.toInstant(TimeZone.UTC) - from.toInstant(TimeZone.UTC)).inWholeMinutes

/** The midnight [day] starts with, on its own wall clock. */
fun startOf(day: LocalDate): LocalDateTime = day.atTime(0, 0)

/** The day after [day]. */
fun dayAfter(day: LocalDate): LocalDate = day.plus(1, DateTimeUnit.DAY)

/** A zone as people say it: "New York" for America/New_York, "UTC" for UTC. */
fun zoneName(timeZone: String): String = timeZone.substringAfterLast('/').replace('_', ' ')

private val EVENT_LOCAL_TIME =
    LocalDateTime.Format {
        date(LocalDate.Formats.ISO)
        char('T')
        hour()
        char(':')
        minute()
    }

/** An event's own time as the server takes it ([com.nothomealone.calendar.data.CalendarEvent.start]): `YYYY-MM-DDTHH:mm`. */
fun eventLocalTime(clock: LocalDateTime): String = EVENT_LOCAL_TIME.format(clock)

/** An all-day event's date as the server takes it: `YYYY-MM-DD`. */
fun eventLocalDate(day: LocalDate): String = day.toString()

/** An event's own `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm` as a wall clock; a date alone is its midnight. */
fun eventLocalTimeOf(text: String): LocalDateTime = if ('T' in text) LocalDateTime.parse(text) else startOf(LocalDate.parse(text))
