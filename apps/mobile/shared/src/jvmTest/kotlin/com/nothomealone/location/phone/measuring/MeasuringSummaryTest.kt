package com.nothomealone.location.phone.measuring

import com.nothomealone.location.phone.JournalEvent
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.location.phone.LocationMode
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.time.Duration
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

class MeasuringSummaryTest {
    private fun row(
        after: Duration,
        event: RowEvent,
        mode: LocationMode? = null,
        count: Int? = null,
        percent: Int? = null,
        chargeMicroAh: Long? = null,
        charging: Boolean? = false,
        detail: String? = null,
    ) = JournalRow(
        at = START + after,
        event = event,
        mode = mode,
        count = count,
        battery = BatteryReading(percent, chargeMicroAh, charging),
        detail = detail,
    )

    private fun summaryOf(
        journal: List<JournalRow>,
        fixes: List<FixRow> = emptyList(),
        runningUntil: Instant? = null,
    ) = MeasuringSummary.of(journal, fixes, runningUntil).associateBy { it.mode }

    @Test
    fun splitsTimeWakeUpsAndUploadsByMode() {
        val summary =
            summaryOf(
                listOf(
                    row(Duration.ZERO, RowEvent.ServiceStarted),
                    row(Duration.ZERO, RowEvent.ModeChanged, LocationMode.Moving),
                    row(1.minutes, RowEvent.FixesDelivered, LocationMode.Moving, count = 1),
                    row(2.minutes, RowEvent.FixesDelivered, LocationMode.Moving, count = 1),
                    row(2.minutes, RowEvent.Uploaded, LocationMode.Moving, count = 2, detail = "stored"),
                    row(30.minutes, RowEvent.ModeChanged, LocationMode.Still),
                    row(90.minutes, RowEvent.FixesDelivered, LocationMode.Still, count = 4),
                    row(90.minutes, RowEvent.Uploaded, LocationMode.Still, count = 4, detail = "retry"),
                    row(150.minutes, RowEvent.ServiceStopped, detail = "SharingOff"),
                ),
            )

        val moving = summary.getValue(LocationMode.Moving)
        assertEquals(30.minutes, moving.time)
        assertEquals(2, moving.wakeUps)
        assertEquals(4.0, moving.wakeUpsPerHour)
        assertEquals(2, moving.fixes)
        assertEquals(1, moving.uploads)
        assertEquals(2, moving.positionsSent)
        assertEquals(0, moving.failedUploads)

        val still = summary.getValue(LocationMode.Still)
        assertEquals(2.hours, still.time)
        assertEquals(1, still.wakeUps)
        assertEquals(4, still.fixes)
        assertEquals(0, still.positionsSent)
        assertEquals(1, still.failedUploads)

        assertEquals(Duration.ZERO, summary.getValue(LocationMode.Live).time)
        assertNull(summary.getValue(LocationMode.Live).wakeUpsPerHour)
    }

    @Test
    fun countsBatteryOnlyOverUnpluggedSpans() {
        val summary =
            summaryOf(
                listOf(
                    row(Duration.ZERO, RowEvent.ModeChanged, LocationMode.Still, percent = 80, chargeMicroAh = 3_000_000),
                    row(1.hours, RowEvent.FixesDelivered, LocationMode.Still, 1, percent = 79, chargeMicroAh = 2_950_000),
                    // Plugged in for an hour: neither span touching it counts.
                    row(2.hours, RowEvent.FixesDelivered, LocationMode.Still, 1, percent = 90, charging = true),
                    row(3.hours, RowEvent.FixesDelivered, LocationMode.Still, 1, percent = 95, chargeMicroAh = 3_500_000),
                    row(4.hours, RowEvent.FixesDelivered, LocationMode.Still, 1, percent = 94, chargeMicroAh = 3_440_000),
                ),
            ).getValue(LocationMode.Still)

        assertEquals(4.hours, summary.time)
        assertEquals(2.hours, summary.unplugged)
        assertEquals(1.0, summary.batteryPercentPerHour)
        assertEquals(55.0, summary.milliampHoursPerHour)
    }

    @Test
    fun leavesOutTheTimeTheAppWasDeadAndCountsTheRunningModeUpToNow() {
        val summary =
            summaryOf(
                listOf(
                    row(Duration.ZERO, RowEvent.ServiceStarted),
                    row(Duration.ZERO, RowEvent.ModeChanged, LocationMode.Live),
                    row(5.minutes, RowEvent.FixesDelivered, LocationMode.Live, 1),
                    // Killed without a stop; started again three hours later.
                    row(3.hours, RowEvent.ServiceStarted),
                    row(3.hours, RowEvent.ModeChanged, LocationMode.Live),
                ),
                runningUntil = START + 3.hours + 10.minutes,
            ).getValue(LocationMode.Live)

        assertEquals(15.minutes, summary.time)
    }

    @Test
    fun takesAccuracyFromEachFix() {
        val fixes = (1..10).map { FixRow(START, LocationMode.Moving, 0.0, 0.0, it.toDouble()) }
        val moving = MeasuringSummary.of(emptyList(), fixes, null).first { it.mode == LocationMode.Moving }

        assertEquals(5.5, moving.accuracyMedianM)
        assertEquals(9.0, moving.accuracy90thM)
    }

    @Test
    fun readsBackWhatItWrites() {
        val delivery =
            JournalEvent.FixesDelivered(
                at = START,
                mode = LocationMode.Live,
                fixes = listOf(fix(12.0), fix(4.0), fix(30.0)),
                batteryPercent = 61,
            )
        val row = MeasuringCsv.journalRow(delivery, BatteryReading(60, 2_000_000, false))

        assertEquals(4.0, row.accuracyMinM)
        assertEquals(12.0, row.accuracyMedianM)
        assertEquals(30.0, row.accuracyMaxM)
        assertEquals(61, row.battery.percent)
        assertEquals(row, MeasuringCsv.journalRow(MeasuringCsv.line(row)))

        val stopped = JournalRow(START, RowEvent.ServiceStopped, detail = "a \"quoted\", reason")
        assertEquals(stopped, MeasuringCsv.journalRow(MeasuringCsv.line(stopped)))
        assertNull(MeasuringCsv.journalRow(MeasuringCsv.JOURNAL_HEADER))

        val fixRows = MeasuringCsv.fixRows(delivery)
        assertEquals(fixRows, fixRows.map { MeasuringCsv.fixRow(MeasuringCsv.line(it)) })
        assertNull(MeasuringCsv.fixRow(MeasuringCsv.FIXES_HEADER))
    }

    private fun fix(accuracyM: Double) = LocationFix(52.2297, 21.0122, accuracyM, START)

    private companion object {
        val START = Instant.parse("2026-12-19T08:00:00Z")
    }
}
