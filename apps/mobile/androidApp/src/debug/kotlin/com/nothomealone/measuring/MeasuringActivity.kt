package com.nothomealone.measuring

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import com.nothomealone.location.phone.LocationServiceControl
import com.nothomealone.location.phone.LocationTuning
import com.nothomealone.location.phone.ModeRequest
import com.nothomealone.location.phone.measuring.ModeSummary
import kotlinx.coroutines.launch
import org.koin.java.KoinJavaComponent.get
import java.util.Locale
import kotlin.time.Clock
import kotlin.time.Duration
import kotlin.time.DurationUnit

/** The FileProvider "Share log" hands the CSV files out through, beside the app's own FileProviders. */
class MeasuringFileProvider : FileProvider()

/**
 * The debug build's "Location measuring" screen (docs/location/measuring.md): the mode the service is in,
 * the per-mode summary of the measuring log, the [LocationTuning] values in use, and Share log and Clear.
 * A developer's tool that never ships in a release build, so its text is plain English here, not in the
 * translated strings, and it is drawn with Foundation alone rather than the app's theme.
 */
class MeasuringActivity : ComponentActivity() {
    private val journal: MeasuringJournal get() = get(MeasuringJournal::class.java)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val running = get<LocationServiceControl>(LocationServiceControl::class.java).running
        setContent {
            val isRunning by running.collectAsState()
            val mode by journal.mode.collectAsState()
            var refreshes by remember { mutableIntStateOf(0) }
            var summary by remember { mutableStateOf<List<ModeSummary>>(emptyList()) }
            val scope = rememberCoroutineScope()
            LaunchedEffect(isRunning, mode, refreshes) {
                summary = journal.summary(runningUntil = if (isRunning) Clock.System.now() else null)
            }
            Column(
                modifier =
                    Modifier
                        .fillMaxSize()
                        .background(Color.White)
                        .safeDrawingPadding()
                        .verticalScroll(rememberScrollState())
                        .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Heading("Service")
                BasicText(if (isRunning) "Running, ${mode?.wire ?: "starting"}" else "Not running")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button("Refresh") { refreshes++ }
                    Button("Share log") { scope.launch { share() } }
                    Button("Clear") {
                        scope.launch {
                            journal.clear()
                            refreshes++
                        }
                    }
                }
                Heading("Per mode")
                SummaryTable(summary)
                Heading("Tuning in use (LocationTuning.kt)")
                tuningLines().forEach { BasicText(it, style = SMALL) }
            }
        }
    }

    /** Hands the log's files to the app the user picks, read through [MeasuringFileProvider]. */
    private suspend fun share() {
        val files = journal.files()
        if (files.isEmpty()) return
        val uris =
            files.mapTo(ArrayList<Uri>()) { FileProvider.getUriForFile(this, "$packageName.measuring", it) }
        val send =
            Intent(Intent.ACTION_SEND_MULTIPLE)
                .setType("text/csv")
                .putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
                .putExtra(Intent.EXTRA_SUBJECT, "NotHomeAlone location measuring log")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        startActivity(Intent.createChooser(send, "Share log"))
    }
}

@Composable
private fun Heading(text: String) {
    BasicText(text, style = TextStyle(fontSize = 18.sp, fontWeight = FontWeight.Bold))
}

@Composable
private fun Button(
    text: String,
    onClick: () -> Unit,
) {
    BasicText(
        text,
        modifier =
            Modifier
                .border(1.dp, Color.Black)
                .clickable(onClick = onClick)
                .padding(horizontal = 12.dp, vertical = 8.dp),
    )
}

/** One row a measure, one column a mode. */
@Composable
private fun SummaryTable(summary: List<ModeSummary>) {
    val rows: List<Pair<String, (ModeSummary) -> String>> =
        listOf(
            "Time" to { it.time.inWholeMinutes.let { minutes -> "${minutes / 60}h ${minutes % 60}m" } },
            "Wake-ups" to { it.wakeUps.toString() },
            "Wake-ups / h" to { it.wakeUpsPerHour.format(1) },
            "Fixes" to { it.fixes.toString() },
            "Accuracy median m" to { it.accuracyMedianM.format(0) },
            "Accuracy 90th m" to { it.accuracy90thM.format(0) },
            "Uploads" to { it.uploads.toString() },
            "Positions sent" to { it.positionsSent.toString() },
            "Failed uploads" to { it.failedUploads.toString() },
            "Unplugged" to { it.unplugged.hours().format(1) + "h" },
            "Battery % / h" to { it.batteryPercentPerHour.format(2) },
            "mAh / h" to { it.milliampHoursPerHour.format(1) },
        )
    Column {
        TableRow("", summary.map { it.mode.wire }, bold = true)
        rows.forEach { (label, value) -> TableRow(label, summary.map(value)) }
    }
}

@Composable
private fun TableRow(
    label: String,
    cells: List<String>,
    bold: Boolean = false,
) {
    val style = if (bold) SMALL.copy(fontWeight = FontWeight.Bold) else SMALL
    Row(modifier = Modifier.padding(vertical = 2.dp)) {
        BasicText(label, modifier = Modifier.weight(1.4f), style = SMALL.copy(fontWeight = FontWeight.Bold))
        cells.forEach { BasicText(it, modifier = Modifier.weight(1f), style = style) }
    }
}

private fun tuningLines(): List<String> =
    listOf(
        "still: ${LocationTuning.still.describe()}",
        "moving: ${LocationTuning.moving.describe()}",
        "live: ${LocationTuning.live.describe()}",
        "still radius: ${LocationTuning.STILL_RADIUS_M} m for ${LocationTuning.stillAfter}",
        "live for: ${LocationTuning.liveFor}",
        "fresh fix timeout: ${LocationTuning.freshFixTimeout}",
        "queue cap: ${LocationTuning.QUEUE_CAP}, batch: ${LocationTuning.BATCH_SIZE}",
        "moving send interval: ${LocationTuning.movingSendInterval}",
        "retry: ${LocationTuning.retryFirst} up to ${LocationTuning.retryMax}",
    )

private fun ModeRequest.describe(): String = "$accuracy, every $interval, at least $minDistanceM m apart, up to $maxDelay late"

private fun Double?.format(decimals: Int): String = this?.let { String.format(Locale.ROOT, "%.${decimals}f", it) } ?: "–"

private fun Duration.hours(): Double = toDouble(DurationUnit.HOURS)

private val SMALL = TextStyle(fontSize = 13.sp)
