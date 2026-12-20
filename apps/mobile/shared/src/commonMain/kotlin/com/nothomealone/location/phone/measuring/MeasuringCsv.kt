package com.nothomealone.location.phone.measuring

import com.nothomealone.location.phone.JournalEvent
import com.nothomealone.location.phone.LocationMode
import kotlin.time.Instant

/** The battery as the debug build reads it with each row; each part null when the phone can't tell. */
data class BatteryReading(
    val percent: Int?,
    /** The charge left in µAh (`BATTERY_PROPERTY_CHARGE_COUNTER`), finer than [percent]. */
    val chargeMicroAh: Long?,
    /** Plugged in to power, so the row's battery says nothing of what sharing uses. */
    val charging: Boolean?,
)

/** What a row of the journal log says happened. */
enum class RowEvent(
    val wire: String,
) {
    ServiceStarted("service-started"),
    ServiceStopped("service-stopped"),
    ModeChanged("mode"),

    /** One wake-up of the service by the source, with one fix or a batch. */
    FixesDelivered("fixes"),
    Uploaded("upload"),
    Refused("refused"),
    Dropped("dropped"),
    PhoneStateSent("phone-state"),

    /** A step of "locate now". */
    Locate("locate"),
}

/** One row of `journal.csv`: a [JournalEvent] without positions, and the battery read with it. */
data class JournalRow(
    val at: Instant,
    val event: RowEvent,
    val mode: LocationMode? = null,
    /** Fixes delivered, positions uploaded, refused or dropped. */
    val count: Int? = null,
    val accuracyMinM: Double? = null,
    val accuracyMedianM: Double? = null,
    val accuracyMaxM: Double? = null,
    val battery: BatteryReading = BatteryReading(null, null, null),
    /** Why the service stopped, an upload's outcome, why positions were dropped or refused, the phone state. */
    val detail: String? = null,
)

/** One row of `fixes.csv`: a fix where it was taken, to judge its quality on a map. */
data class FixRow(
    val takenAt: Instant,
    val mode: LocationMode,
    val latitude: Double,
    val longitude: Double,
    val accuracyM: Double,
)

/**
 * The debug build's measuring log, as CSV (docs/location/measuring.md): `journal.csv` holds what the location
 * service did and the battery with it, `fixes.csv` the positions apart, so the journal can be shared and read
 * on its own. Written and read here, so the summary reads exactly what was written.
 */
object MeasuringCsv {
    const val JOURNAL_HEADER =
        "time,event,mode,count,accuracy_min_m,accuracy_median_m,accuracy_max_m," +
            "battery_percent,charge_uah,charging,detail"
    const val FIXES_HEADER = "taken_at,mode,latitude,longitude,accuracy_m"

    /** [event] as a journal row, with [battery] read now; a delivery keeps the percent it was sent with. */
    fun journalRow(
        event: JournalEvent,
        battery: BatteryReading,
    ): JournalRow =
        when (event) {
            is JournalEvent.ServiceStarted -> {
                JournalRow(event.at, RowEvent.ServiceStarted, battery = battery)
            }

            is JournalEvent.ServiceStopped -> {
                JournalRow(event.at, RowEvent.ServiceStopped, battery = battery, detail = event.reason)
            }

            is JournalEvent.ModeChanged -> {
                JournalRow(event.at, RowEvent.ModeChanged, mode = event.mode, battery = battery)
            }

            is JournalEvent.FixesDelivered -> {
                val accuracies = event.fixes.map { it.accuracyM }.sorted()
                JournalRow(
                    at = event.at,
                    event = RowEvent.FixesDelivered,
                    mode = event.mode,
                    count = event.fixes.size,
                    accuracyMinM = accuracies.firstOrNull(),
                    accuracyMedianM = median(accuracies),
                    accuracyMaxM = accuracies.lastOrNull(),
                    battery = battery.copy(percent = event.batteryPercent ?: battery.percent),
                )
            }

            is JournalEvent.Uploaded -> {
                JournalRow(
                    at = event.at,
                    event = RowEvent.Uploaded,
                    mode = event.mode,
                    count = event.count,
                    battery = battery,
                    detail = event.outcome,
                )
            }

            is JournalEvent.Refused -> {
                JournalRow(
                    at = event.at,
                    event = RowEvent.Refused,
                    count = event.reasons.size,
                    battery = battery,
                    detail = event.reasons.values.joinToString(";"),
                )
            }

            is JournalEvent.Dropped -> {
                JournalRow(event.at, RowEvent.Dropped, count = event.count, battery = battery, detail = event.reason)
            }

            is JournalEvent.PhoneStateSent -> {
                JournalRow(event.at, RowEvent.PhoneStateSent, battery = battery, detail = event.state.wire)
            }

            is JournalEvent.Locate -> {
                JournalRow(event.at, RowEvent.Locate, battery = battery, detail = event.step)
            }
        }

    /** The fixes [event] delivered, if it is a delivery. */
    fun fixRows(event: JournalEvent): List<FixRow> =
        if (event is JournalEvent.FixesDelivered) {
            event.fixes.map { FixRow(it.recordedAt, event.mode, it.latitude, it.longitude, it.accuracyM) }
        } else {
            emptyList()
        }

    fun line(row: JournalRow): String =
        listOf(
            row.at.toString(),
            row.event.wire,
            row.mode?.wire,
            row.count?.toString(),
            row.accuracyMinM?.toString(),
            row.accuracyMedianM?.toString(),
            row.accuracyMaxM?.toString(),
            row.battery.percent?.toString(),
            row.battery.chargeMicroAh?.toString(),
            row.battery.charging?.toString(),
            row.detail,
        ).joinToString(",") { escape(it.orEmpty()) }

    fun line(row: FixRow): String = listOf(row.takenAt, row.mode.wire, row.latitude, row.longitude, row.accuracyM).joinToString(",")

    /** The row [line] holds; null for the header or a line cut short, as by the app ending mid-write. */
    fun journalRow(line: String): JournalRow? {
        val cells = cells(line)
        if (cells.size != JOURNAL_COLUMNS) return null
        val at = cells[0].toInstantOrNull() ?: return null
        val event = RowEvent.entries.find { it.wire == cells[1] } ?: return null
        return JournalRow(
            at = at,
            event = event,
            mode = cells[2].toModeOrNull(),
            count = cells[3].toIntOrNull(),
            accuracyMinM = cells[4].toDoubleOrNull(),
            accuracyMedianM = cells[5].toDoubleOrNull(),
            accuracyMaxM = cells[6].toDoubleOrNull(),
            battery = BatteryReading(cells[7].toIntOrNull(), cells[8].toLongOrNull(), cells[9].toBooleanStrictOrNull()),
            detail = cells[10].ifEmpty { null },
        )
    }

    fun fixRow(line: String): FixRow? {
        val cells = line.split(',')
        if (cells.size != FIXES_COLUMNS) return null
        return FixRow(
            takenAt = cells[0].toInstantOrNull() ?: return null,
            mode = cells[1].toModeOrNull() ?: return null,
            latitude = cells[2].toDoubleOrNull() ?: return null,
            longitude = cells[3].toDoubleOrNull() ?: return null,
            accuracyM = cells[4].toDoubleOrNull() ?: return null,
        )
    }

    private const val JOURNAL_COLUMNS = 11
    private const val FIXES_COLUMNS = 5

    /** RFC 4180: a cell with a comma, a quote or a line break goes in quotes, its quotes doubled. */
    private fun escape(cell: String): String =
        if (cell.any { it == ',' || it == '"' || it == '\n' || it == '\r' }) {
            "\"" + cell.replace("\"", "\"\"") + "\""
        } else {
            cell
        }

    private fun cells(line: String): List<String> {
        val cells = mutableListOf<String>()
        val cell = StringBuilder()
        var quoted = false
        var i = 0
        while (i < line.length) {
            val c = line[i]
            when {
                quoted && c == '"' && line.getOrNull(i + 1) == '"' -> {
                    cell.append('"')
                    i++
                }

                c == '"' -> {
                    quoted = !quoted
                }

                c == ',' && !quoted -> {
                    cells += cell.toString()
                    cell.clear()
                }

                else -> {
                    cell.append(c)
                }
            }
            i++
        }
        cells += cell.toString()
        return cells
    }

    private fun String.toInstantOrNull(): Instant? = runCatching { Instant.parse(this) }.getOrNull()

    private fun String.toModeOrNull(): LocationMode? = LocationMode.entries.find { it.wire == this }
}

/** The middle of [sorted], or the mean of its two middle values; null when empty. */
internal fun median(sorted: List<Double>): Double? =
    when {
        sorted.isEmpty() -> null
        sorted.size % 2 == 1 -> sorted[sorted.size / 2]
        else -> (sorted[sorted.size / 2 - 1] + sorted[sorted.size / 2]) / 2
    }
