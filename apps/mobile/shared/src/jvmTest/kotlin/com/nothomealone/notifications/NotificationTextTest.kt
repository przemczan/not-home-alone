package com.nothomealone.notifications

import com.nothomealone.text.ArgumentFormat
import com.nothomealone.text.TextArgument
import com.nothomealone.text.textArgumentsOf
import kotlinx.coroutines.test.runTest
import org.jetbrains.compose.resources.ResourceEnvironment
import org.jetbrains.compose.resources.getSystemResourceEnvironment
import java.util.Locale
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.time.Instant

class NotificationTextTest {
    private val systemLocale = Locale.getDefault()

    @AfterTest
    fun restoreTheLocale() {
        Locale.setDefault(systemLocale)
    }

    /** The resources in [language], as AppLanguageEnvironment makes them: by the default locale. */
    private fun environment(language: String): ResourceEnvironment {
        Locale.setDefault(Locale.forLanguageTag(language))
        return getSystemResourceEnvironment()
    }

    private suspend fun textOf(
        namespace: String,
        titleKey: String,
        bodyKey: String?,
        params: Map<String, Any> = emptyMap(),
        language: String = "en",
    ): NotificationText =
        notificationText(
            Notification(
                id = "n1",
                namespace = namespace,
                titleKey = titleKey,
                bodyKey = bodyKey,
                params = params,
                link = null,
                createdAt = Instant.parse("2026-12-16T08:00:00Z"),
                readAt = null,
            ),
            environment(language),
            language,
        )

    @Test
    fun namedParamsFillTheirPlaceholders() =
        runTest {
            val text = textOf("notifications", "admin-reset.title", "admin-reset.body", mapOf("adminName" to "Tomek"))

            assertEquals("An admin was reset", text.title)
            assertEquals(
                "Tomek's password and second factor were reset from the server. If you didn't expect this, check the audit log.",
                text.body,
            )
        }

    @Test
    fun paramsGoWhereEachLanguagePutsThem() =
        runTest {
            val params = mapOf("memberName" to "Ola", "taskTitle" to "Water the plants", "points" to 5.0, "count" to 5.0)

            val english = textOf("tasks", "notifications.taskWaitingForApproval.title", "notifications.taskWaitingForApproval.body", params)
            val polish =
                textOf("tasks", "notifications.taskWaitingForApproval.title", "notifications.taskWaitingForApproval.body", params, "pl")

            assertEquals("Ola finished a task", english.title)
            assertEquals("Water the plants is waiting for your approval, for 5 points", english.body)
            assertEquals("Water the plants" in polish.body.orEmpty(), true)
            assertEquals("5" in polish.body.orEmpty(), true)
        }

    @Test
    fun theCountPicksThePluralForm() =
        runTest {
            val one =
                textOf(
                    "chat",
                    "notifications.privateMessage.title",
                    "notifications.privateMessage.body",
                    mapOf(
                        "context" to "direct",
                        "author" to "Tomek",
                        "count" to 1.0,
                    ),
                )
            val many =
                textOf(
                    "chat",
                    "notifications.privateMessage.title",
                    "notifications.privateMessage.body",
                    mapOf(
                        "context" to "direct",
                        "author" to "Tomek",
                        "count" to 3.0,
                    ),
                )

            assertEquals("Tomek", one.title)
            assertEquals("1 new message", one.body)
            assertEquals("3 new messages", many.body)
        }

    @Test
    fun theContextPicksItsVariantAndAKebabCaseContextToo() =
        runTest {
            val text =
                textOf(
                    "notifications",
                    "backup-failed.title",
                    "backup-failed.body",
                    mapOf(
                        "context" to "out-of-space",
                        "day" to "15 December",
                    ),
                )

            assertEquals("A backup failed", text.title)
            assertEquals("The backup of 15 December wasn't copied off the server: the backup destination is full.", text.body)
        }

    @Test
    fun aContextWithNoVariantFallsBackToTheKeyItself() =
        runTest {
            val text = textOf("notifications", "admin-reset.title", null, mapOf("context" to "unknown"))

            assertEquals("An admin was reset", text.title)
            assertNull(text.body)
        }

    @Test
    fun numbersAndDatesAreFormattedForTheLanguage() =
        runTest {
            val params = mapOf("context" to "reserve", "free" to 2.5, "reserve" to 10.0)
            val english = textOf("notifications", "free-space-low.title", "free-space-low.body", params)
            val polish = textOf("notifications", "free-space-low.title", "free-space-low.body", params, "pl")
            val event =
                textOf(
                    "calendar",
                    "notifications.eventReminder.title",
                    "notifications.eventReminder.body",
                    mapOf("context" to "timed", "event" to "Parents' evening", "date" to "2026-12-15", "time" to "19:00"),
                )

            assertEquals("Free space is below the reserve", english.title)
            assertEquals(true, english.body.orEmpty().startsWith("2.5 GB left"))
            assertEquals(true, "zostało 2,5 GB" in polish.body.orEmpty())
            assertEquals("\"Parents' evening\" starts Tuesday 15 December at 19:00", event.body)
        }

    @Test
    fun aDateSentAsItsUtcMidnightShowsItsDay() =
        runTest {
            val midnight = 1_810_080_000_000
            val titleKey = "notifications.documentExpires.title"
            val bodyKey = "notifications.documentExpires.body"
            val params = mapOf("context" to "1-week", "title" to "Car inspection", "date" to midnight.toDouble())
            val english = textOf("documents", titleKey, bodyKey, params)
            val polish = textOf("documents", titleKey, bodyKey, params + ("date" to midnight.toString()), "pl")

            assertEquals("Car inspection expires in 1 week", english.title)
            assertEquals("On 12 May 2027", english.body)
            assertEquals("Dnia 12 maja 2027", polish.body)
        }

    @Test
    fun aMissingKeyReadsAsANewNotificationWithNoBody() =
        runTest {
            val text = textOf("notifications", "from-a-newer-server.title", "from-a-newer-server.body")
            val polish = textOf("no-such-namespace", "x.title", "x.body", language = "pl")

            assertEquals("New notification", text.title)
            assertNull(text.body)
            assertEquals("Nowe powiadomienie", polish.title)
        }

    @Test
    fun aMissingParamLeavesItsPlaceEmpty() =
        runTest {
            val text = textOf("notifications", "admin-reset.title", "admin-reset.body")

            assertEquals(true, text.body.orEmpty().startsWith("'s password"))
        }

    @Test
    fun resourceNamesFollowTheConverter() {
        assertEquals("shopping_list_notifications_item_added_title", resourceNameOf("shopping-list", "notifications.itemAdded.title"))
        assertEquals(
            listOf(TextArgument("free", ArgumentFormat.Number), TextArgument("reserve", ArgumentFormat.Number)),
            textArgumentsOf("notifications_free_space_low_body_reserve"),
        )
    }

    @Test
    fun wholeNumbersHaveNoDecimals() {
        assertEquals("12", formatNumber(12.0, "en"))
        assertEquals("1.25", formatNumber(1.25, "en"))
        assertEquals("1,5", formatNumber(1.5, "pl"))
        assertEquals("-3", formatNumber(-3.0, "pl"))
    }
}
