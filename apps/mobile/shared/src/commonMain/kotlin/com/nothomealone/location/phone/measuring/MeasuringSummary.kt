package com.nothomealone.location.phone.measuring

import com.nothomealone.location.phone.JournalEvent
import com.nothomealone.location.phone.LocationMode
import kotlin.math.ceil
import kotlin.time.Duration
import kotlin.time.DurationUnit
import kotlin.time.Instant

/**
 * What the measuring log says of one mode, to compare with docs/location/android.md#modes. Battery use counts
 * only the time [unplugged]; null where the log holds no such span.
 */
data class ModeSummary(
    val mode: LocationMode,
    /** How long the service ran in this mode. */
    val time: Duration,
    /** Deliveries of the source, each waking the service. */
    val wakeUps: Int,
    val fixes: Int,
    val accuracyMedianM: Double?,
    val accuracy90thM: Double?,
    val uploads: Int,
    /** Positions in uploads the server stored. */
    val positionsSent: Int,
    /** Uploads answered with anything but `stored`. */
    val failedUploads: Int,
    /** Of [time], what was measured with the phone unplugged. */
    val unplugged: Duration,
    val batteryPercentPerHour: Double?,
    /** From the charge counter, over its own unplugged spans; null on a phone without one. */
    val milliampHoursPerHour: Double?,
) {
    val wakeUpsPerHour: Double? get() = perHour(wakeUps.toDouble(), time)
}

/**
 * Sums the measuring log per mode (docs/location/measuring.md). A mode's time runs from its `mode` row to the
 * next mode, or to the service stopping; a `service-started` with no stop before it, as after the app was
 * killed, ends the mode at the row before, so the time the app was dead counts for none. Battery use is the
 * drop between two rows of the same mode that were both unplugged.
 */
object MeasuringSummary {
    /** [runningUntil]: now, while the service runs, so the mode it is in counts up to now. */
    fun of(
        journal: List<JournalRow>,
        fixes: List<FixRow>,
        runningUntil: Instant?,
    ): List<ModeSummary> {
        val totals = LocationMode.entries.associateWith { Totals() }
        var mode: LocationMode? = null
        var previous: JournalRow? = null
        for (row in journal) {
            val before = previous
            if (before != null && mode != null && row.event != RowEvent.ServiceStarted && row.at >= before.at) {
                totals.getValue(mode).addSpan(before, row)
            }
            when (row.event) {
                RowEvent.ServiceStarted, RowEvent.ServiceStopped -> {
                    mode = null
                }

                RowEvent.ModeChanged -> {
                    mode = row.mode
                }

                RowEvent.FixesDelivered -> {
                    row.mode?.let { totals.getValue(it).addDelivery(row) }
                }

                RowEvent.Uploaded -> {
                    row.mode?.let { totals.getValue(it).addUpload(row) }
                }

                RowEvent.Refused, RowEvent.Dropped, RowEvent.PhoneStateSent, RowEvent.Locate -> {}
            }
            previous = row
        }
        val last = previous
        if (runningUntil != null && mode != null && last != null && runningUntil > last.at) {
            totals.getValue(mode).time += runningUntil - last.at
        }
        val accuracies = fixes.groupBy({ it.mode }, { it.accuracyM }).mapValues { (_, values) -> values.sorted() }
        return LocationMode.entries.map { totals.getValue(it).summary(it, accuracies[it].orEmpty()) }
    }

    private class Totals {
        var time = Duration.ZERO
        var wakeUps = 0
        var fixes = 0
        var uploads = 0
        var positionsSent = 0
        var failedUploads = 0
        var unplugged = Duration.ZERO
        var percentDrop = 0
        var chargeTime = Duration.ZERO
        var chargeDropMicroAh = 0L

        fun addSpan(
            from: JournalRow,
            to: JournalRow,
        ) {
            val span = to.at - from.at
            time += span
            if (from.battery.charging != false || to.battery.charging != false) return
            val fromPercent = from.battery.percent
            val toPercent = to.battery.percent
            if (fromPercent != null && toPercent != null) {
                unplugged += span
                percentDrop += fromPercent - toPercent
            }
            val fromCharge = from.battery.chargeMicroAh
            val toCharge = to.battery.chargeMicroAh
            if (fromCharge != null && toCharge != null) {
                chargeTime += span
                chargeDropMicroAh += fromCharge - toCharge
            }
        }

        fun addDelivery(row: JournalRow) {
            wakeUps++
            fixes += row.count ?: 0
        }

        fun addUpload(row: JournalRow) {
            uploads++
            if (row.detail == JournalEvent.Uploaded.STORED) positionsSent += row.count ?: 0 else failedUploads++
        }

        fun summary(
            mode: LocationMode,
            sortedAccuracies: List<Double>,
        ) = ModeSummary(
            mode = mode,
            time = time,
            wakeUps = wakeUps,
            fixes = fixes,
            accuracyMedianM = median(sortedAccuracies),
            accuracy90thM = percentile(sortedAccuracies, NINETIETH),
            uploads = uploads,
            positionsSent = positionsSent,
            failedUploads = failedUploads,
            unplugged = unplugged,
            batteryPercentPerHour = perHour(percentDrop.toDouble(), unplugged),
            milliampHoursPerHour = perHour(chargeDropMicroAh / MICRO_AH_PER_MAH, chargeTime),
        )
    }

    private const val NINETIETH = 0.9
    private const val MICRO_AH_PER_MAH = 1000.0
}

/** The nearest-rank [fraction] percentile of [sorted]; null when empty. */
internal fun percentile(
    sorted: List<Double>,
    fraction: Double,
): Double? = if (sorted.isEmpty()) null else sorted[(ceil(fraction * sorted.size).toInt() - 1).coerceIn(sorted.indices)]

private fun perHour(
    amount: Double,
    over: Duration,
): Double? = if (over <= Duration.ZERO) null else amount / over.toDouble(DurationUnit.HOURS)
