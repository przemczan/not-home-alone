package com.nothomealone.store

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.toAwtImage
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SkikoComposeUiTest
import androidx.compose.ui.unit.Density
import com.nothomealone.calendar.CalendarFixture
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.calendar.ui.CalendarActions
import com.nothomealone.calendar.ui.CalendarContent
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.chat.ChatStates
import com.nothomealone.chat.ConversationFixture
import com.nothomealone.chat.MessageFilesFixture
import com.nothomealone.chat.TestImages
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.ui.ConversationContent
import com.nothomealone.chat.ui.ConversationScreenActions
import com.nothomealone.chat.ui.ConversationsActions
import com.nothomealone.chat.ui.ConversationsContent
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationHost
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.PlaceName
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.mapState
import com.nothomealone.location.sharingState
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.MapPanelsUiState
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.NotesStates
import com.nothomealone.notes.notesTime
import com.nothomealone.notes.ui.NotesContent
import com.nothomealone.notes.ui.NotesListActions
import com.nothomealone.shell.LocalMainTabs
import com.nothomealone.shell.ShellScreenshotTest
import com.nothomealone.shell.mainTabs
import com.nothomealone.shoppinglist.ShoppingStates
import com.nothomealone.shoppinglist.ui.ShoppingListActions
import com.nothomealone.shoppinglist.ui.ShoppingListContent
import com.nothomealone.tasks.TasksStates
import com.nothomealone.tasks.ui.TasksContent
import com.nothomealone.tasks.ui.TasksScreenActions
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import kotlinx.datetime.TimeZone
import java.awt.image.BufferedImage
import java.io.File
import javax.imageio.ImageIO
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.time.Duration.Companion.minutes

/**
 * Writes the store's screenshots, `1.png` to `8.png` in [FOLDER], when `pnpm screenshots:store` runs it: never with the
 * other tests, as it checks nothing. Each is a screen of the app in light, in English, on a phone of 390 × 780 dp, as
 * Play takes at most twice as long as wide, at three pixels to a dp and without alpha (fastlane/README.md, Limits). The
 * screens show what the screenshot tests' fixtures hold; the family map is [MadeUpTown].
 */
@OptIn(ExperimentalTestApi::class)
class StoreScreenshotTest {
    private val systemTimeZone = java.util.TimeZone.getDefault()

    @BeforeTest
    fun useUtc() = java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"))

    @AfterTest
    fun reset() = java.util.TimeZone.setDefault(systemTimeZone)

    /** In the store's order. */
    private val screenshots: List<(File) -> Unit> =
        listOf(
            { file -> ShellScreenshotTest().showToday(ThemeMode.Light) { show -> onPhone(file, show) } },
            screen { ShoppingList() },
            screen { Calendar() },
            screen { Chats() },
            screen { ChatWithAttachments() },
            screen { FamilyMap() },
            screen { Tasks() },
            screen { Notes() },
        )

    @Test
    fun writeEveryScreenshot() {
        FOLDER.listFiles { file -> file.extension == "png" }.orEmpty().forEach { it.delete() }
        screenshots.forEachIndexed { index, write -> write(FOLDER.resolve("${index + 1}.png")) }
    }

    private fun screen(content: @Composable () -> Unit): (File) -> Unit =
        { file ->
            // Each time, as the whole app, which Today starts, puts in its own.
            TestImages.install(SCALE)
            onPhone(file) {
                setContent(content)
                waitForIdle()
                // The pictures Coil hands over.
                mainClock.advanceTimeBy(SETTLE_MILLIS)
                waitForIdle()
            }
        }

    /** Writes to [file] what [show] leaves on the phone's screen. */
    private fun onPhone(
        file: File,
        show: ComposeUiTest.() -> Unit,
    ) = SkikoComposeUiTest(width = WIDTH * SCALE, height = HEIGHT * SCALE, density = Density(SCALE.toFloat())).runTest {
        show()
        val drawn = captureToImage().toAwtImage()
        val opaque = BufferedImage(drawn.width, drawn.height, BufferedImage.TYPE_INT_RGB)
        opaque.createGraphics().apply { drawImage(drawn, 0, 0, null) }.dispose()
        check(ImageIO.write(opaque, "png", file)) { "$file couldn't be written" }
    }

    @Composable
    private fun ShoppingList() =
        NhaTheme(ThemeMode.Light) {
            ShoppingListContent(ShoppingStates.listState(), ShoppingListActions(), rememberSnackbarHostState())
        }

    @Composable
    private fun Calendar() =
        CalendarStates.Host(ThemeMode.Light, mainTabs(selected = "Calendar")) {
            CalendarContent(CalendarStates.state(CalendarView.Month), CalendarFixture.NOW, CalendarActions())
        }

    @Composable
    private fun Chats() =
        NhaTheme(ThemeMode.Light) {
            val uiState = ChatStates.listState()
            val unread = uiState.loaded.orEmpty().sumOf { it.unreadCount }
            CompositionLocalProvider(LocalMainTabs provides mainTabs(selected = "Chat", unreadChats = unread)) {
                ConversationsContent(
                    uiState = uiState,
                    now = ChatStates.NOW,
                    timeZone = TimeZone.UTC,
                    actions = ConversationsActions(links = ConversationFixture.links),
                    snackbar = rememberSnackbarHostState(),
                )
            }
        }

    @Composable
    private fun ChatWithAttachments() =
        NhaTheme(ThemeMode.Light) {
            ConversationContent(
                uiState = MessageFilesFixture.uiState(),
                draft = ComposerDraft(),
                now = ChatStates.NOW,
                timeZone = TimeZone.UTC,
                snackbar = rememberSnackbarHostState(),
                actions = ConversationScreenActions(),
            )
        }

    @Composable
    private fun FamilyMap() =
        LocationHost(ThemeMode.Light) {
            LocationMapContent(
                uiState = mapState(familyInTown).copy(places = placesInTown),
                map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                panelsUiState = MapPanelsUiState(sharingState()),
                canSetUpMap = false,
                now = LocationStates.NOW,
                renderers = FamilyMapRenderers(mapLibre = MadeUpTownMap),
                actions = LocationMapActions(onCheckIn = {}),
                timeZone = TimeZone.UTC,
            )
        }

    @Composable
    private fun Tasks() =
        CalendarStates.Host(ThemeMode.Light, mainTabs(selected = "More")) {
            TasksContent(TasksStates.state(), TasksScreenActions(), rememberSnackbarHostState(), reminderTime = { "08:00" })
        }

    @Composable
    private fun Notes() =
        NotesHost(FakeNotesRepository()) { host ->
            val uiState = NotesStates.listState()
            NotesContent(uiState, host.optionsOf(uiState), notesTime, NotesListActions())
        }

    private companion object {
        /** From apps/mobile/shared, where Gradle runs the tests. */
        val FOLDER = File("../fastlane/metadata/android/en-US/images/phoneScreenshots")
        const val WIDTH = 390
        const val HEIGHT = 780
        const val SCALE = 3
        const val SETTLE_MILLIS = 1_000L

        val placesInTown =
            listOf(
                LocationStates.home.copy(centre = MadeUpTown.latLng(MadeUpTown.home), radiusMeters = 60),
                LocationStates.school.copy(centre = MadeUpTown.latLng(MadeUpTown.school), radiusMeters = 80),
                LocationStates.pool.copy(centre = MadeUpTown.latLng(MadeUpTown.pool), radiusMeters = 50),
            )

        /** Anna at Home, Ola at School, Tomek by the market and Jan in the park. */
        val familyInTown =
            with(LocationStates) {
                listOf(
                    onMap(ola, 3.minutes, PlaceName.AtPlace("School", SCHOOL_ID), battery = 64, at = MadeUpTown.latLng(MadeUpTown.school)),
                    onMap(
                        tomek,
                        5.minutes,
                        PlaceName.Near("High Street", null),
                        battery = 91,
                        at = MadeUpTown.latLng(MadeUpTown.byTheMarket),
                    ),
                    onMap(jan, 2.minutes, PlaceName.Near("Linden Park", null), battery = 58, at = MadeUpTown.latLng(MadeUpTown.inThePark)),
                    onMap(
                        anna,
                        1.minutes,
                        PlaceName.AtPlace("Home", HOME_ID),
                        battery = 80,
                        at = MadeUpTown.latLng(MadeUpTown.home),
                        isYou = true,
                    ),
                )
            }
    }
}
