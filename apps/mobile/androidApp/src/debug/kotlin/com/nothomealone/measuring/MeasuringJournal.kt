package com.nothomealone.measuring

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.util.Log
import com.nothomealone.location.phone.JournalEvent
import com.nothomealone.location.phone.LocationJournal
import com.nothomealone.location.phone.LocationMode
import com.nothomealone.location.phone.measuring.BatteryReading
import com.nothomealone.location.phone.measuring.MeasuringCsv
import com.nothomealone.location.phone.measuring.MeasuringSummary
import com.nothomealone.location.phone.measuring.ModeSummary
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.time.Instant

/**
 * The debug build's [LocationJournal] (docs/location/measuring.md): each event goes to logcat as the shipped
 * builds log it, and to `files/location-measuring/` as a row of `journal.csv`, its fixes as rows of
 * `fixes.csv`, with the battery read at that moment. It replaces the platform module's journal through
 * `buildTypeModule`, so the release build never writes these files.
 *
 * [record] only hands the event to a channel: one writer thread reads the battery and appends, so the
 * service never waits on the disk. The summary, the files to share and Clear run on that same thread, so
 * none of them sees a file half rotated.
 */
class MeasuringJournal(
    private val context: Context,
) : LocationJournal {
    private val directory = File(context.filesDir, DIRECTORY)
    private val writer = Dispatchers.IO.limitedParallelism(1)
    private val events = Channel<JournalEvent>(Channel.UNLIMITED)
    private val modeNow = MutableStateFlow<LocationMode?>(null)

    /** The mode the service is in, while it runs in this process; null otherwise. */
    val mode: StateFlow<LocationMode?> = modeNow.asStateFlow()

    init {
        CoroutineScope(SupervisorJob() + writer).launch {
            for (event in events) write(event)
        }
    }

    override fun record(event: JournalEvent) {
        when (event) {
            is JournalEvent.ModeChanged -> {
                modeNow.value = event.mode
            }

            is JournalEvent.ServiceStarted, is JournalEvent.ServiceStopped -> {
                modeNow.value = null
            }

            else -> {}
        }
        events.trySend(event)
    }

    /** The per-mode summary of everything logged; [runningUntil] as [MeasuringSummary.of] takes it. */
    suspend fun summary(runningUntil: Instant?): List<ModeSummary> =
        withContext(writer) {
            MeasuringSummary.of(
                journal = lines(JOURNAL).mapNotNull(MeasuringCsv::journalRow),
                fixes = lines(FIXES).mapNotNull(MeasuringCsv::fixRow),
                runningUntil = runningUntil,
            )
        }

    /** The log's files there are, each previous file before the current. */
    suspend fun files(): List<File> =
        withContext(writer) {
            listOf(JOURNAL, FIXES).flatMap { listOf(previous(it), File(directory, it)) }.filter(File::exists)
        }

    /** Deletes the log; the next event starts it again. */
    suspend fun clear() {
        withContext(writer) { directory.deleteRecursively() }
    }

    private fun write(event: JournalEvent) {
        val row = MeasuringCsv.journalRow(event, readBattery())
        val line = MeasuringCsv.line(row)
        Log.i(TAG, line)
        append(JOURNAL, MeasuringCsv.JOURNAL_HEADER, listOf(line))
        val fixes = MeasuringCsv.fixRows(event)
        if (fixes.isNotEmpty()) append(FIXES, MeasuringCsv.FIXES_HEADER, fixes.map(MeasuringCsv::line))
    }

    /**
     * Appends [lines], starting the file with [header]. Past [MAX_BYTES] the file becomes the previous one,
     * replacing the one before, so the log keeps at most twice that a file.
     */
    private fun append(
        name: String,
        header: String,
        lines: List<String>,
    ) {
        directory.mkdirs()
        val file = File(directory, name)
        if (file.length() > MAX_BYTES) {
            val previous = previous(name)
            previous.delete()
            file.renameTo(previous)
        }
        val text = lines.joinToString("") { "$it\n" }
        file.appendText(if (file.exists()) text else "$header\n$text")
    }

    private fun lines(name: String): List<String> =
        listOf(previous(name), File(directory, name)).filter(File::exists).flatMap(File::readLines)

    private fun previous(name: String) = File(directory, name.replace(".csv", ".previous.csv"))

    /**
     * The level and the charge counter from [BatteryManager]; whether plugged in from the sticky
     * `ACTION_BATTERY_CHANGED`, which a null receiver reads without registering. The counter is
     * `Int.MIN_VALUE` or 0 on a phone that doesn't keep one
     * ([BATTERY_PROPERTY_CHARGE_COUNTER](https://developer.android.com/reference/android/os/BatteryManager#BATTERY_PROPERTY_CHARGE_COUNTER)).
     */
    private fun readBattery(): BatteryReading {
        val manager = context.getSystemService(BatteryManager::class.java)
        val percent = manager?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)?.takeIf { it in 0..100 }
        val charge = manager?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER)?.takeIf { it > 0 }
        val status = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val plugged = status?.getIntExtra(BatteryManager.EXTRA_PLUGGED, -1)?.takeIf { it >= 0 }
        return BatteryReading(percent = percent, chargeMicroAh = charge?.toLong(), charging = plugged?.let { it != 0 })
    }

    private companion object {
        const val TAG = "NHA-Location"
        const val DIRECTORY = "location-measuring"
        const val JOURNAL = "journal.csv"
        const val FIXES = "fixes.csv"
        const val MAX_BYTES = 5L * 1024 * 1024
    }
}
