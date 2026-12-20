package com.nothomealone.notifications.push

import android.Manifest
import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class NotificationPresenterTest {
    private val application: Application = ApplicationProvider.getApplicationContext()
    private val context: Context = application
    private val manager = context.getSystemService(NotificationManager::class.java)
    private val presenter = NotificationPresenter(context)

    @Before
    fun setUp() {
        shadowOf(application).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        // The app's launcher activity, which the shared module's test manifest doesn't have.
        val launcher = ComponentName(context.packageName, "com.nothomealone.MainActivity")
        val packages = shadowOf(context.packageManager)
        packages.addActivityIfNotPresent(launcher)
        packages.addIntentFilterForActivity(
            launcher,
            IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) },
        )
    }

    @Test
    fun aNewerPushOfTheSameTagReplacesTheShownOne() =
        runBlocking {
            presenter.show(payload(tag = "chat:room-1", title = "Anna: hi"))
            presenter.show(payload(tag = "chat:room-1", title = "Anna: are you there?"))

            val shown = manager.activeNotifications
            assertEquals(1, shown.size)
            assertEquals("chat:room-1", shown.single().tag)
            assertEquals("Anna: are you there?", onlyShown().extras.getString(Notification.EXTRA_TITLE))
        }

    @Test
    fun pushesOfOtherTagsAreShownSideBySide() =
        runBlocking {
            presenter.show(payload(tag = "chat:room-1"))
            presenter.show(payload(tag = "chat:room-2"))

            assertEquals(setOf("chat:room-1", "chat:room-2"), manager.activeNotifications.map { it.tag }.toSet())
        }

    @Test
    fun theBodyIsLeftOutWhenEmpty() =
        runBlocking {
            presenter.show(payload(body = ""))

            assertNull(onlyShown().extras.getCharSequence(Notification.EXTRA_TEXT))
        }

    @Test
    fun aKnownModuleShowsInItsOwnChannelNamedByTheModule() =
        runBlocking {
            presenter.show(payload(namespace = "chat"))

            val channel = manager.getNotificationChannel("module.chat")
            assertEquals("Chat", channel.name.toString())
            assertEquals(NotificationManager.IMPORTANCE_DEFAULT, channel.importance)
            assertEquals("module.chat", onlyShown().channelId)
        }

    @Test
    fun anUnknownModuleShowsInTheOtherChannel() =
        runBlocking {
            presenter.show(payload(namespace = "fromANewerServer"))

            assertNull(manager.getNotificationChannel("module.fromANewerServer"))
            assertEquals("Other notifications", manager.getNotificationChannel("other").name.toString())
            assertEquals("other", onlyShown().channelId)
        }

    @Test
    fun nothingIsShownWithoutThePermission() =
        runBlocking {
            shadowOf(application).denyPermissions(Manifest.permission.POST_NOTIFICATIONS)

            presenter.show(payload())

            assertTrue(manager.activeNotifications.isEmpty())
        }

    @Test
    fun nothingIsShownWhenNotificationsAreOffInSettings() =
        runBlocking {
            shadowOf(manager).setNotificationsEnabled(false)

            presenter.show(payload())

            assertTrue(manager.activeNotifications.isEmpty())
        }

    @Test
    fun aTapOpensTheAppWithTheNotificationsIdAndLink() =
        runBlocking {
            presenter.show(payload(id = "n-42", link = "/chat/room-1"))

            val tap = shadowOf(onlyShown().contentIntent).savedIntent
            assertEquals(context.packageName, tap.component?.packageName)
            assertEquals(NotificationTap(id = "n-42", link = "/chat/room-1"), tap.notificationTap())
        }

    @Test
    fun aPushWithAnActionShowsSilentlyInItsOwnChannelAndItsTapCarriesTheAction() =
        runBlocking {
            val locate =
                PushPayload(
                    v = PushPayload.VERSION,
                    id = "p-1",
                    namespace = "location",
                    title = "Anna asked where you are",
                    body = "",
                    link = "/location",
                    tag = "location:locate",
                    action = PushPayload.ACTION_LOCATE,
                )

            presenter.show(locate, ActionChannel(id = "location.locate", name = "Locate now", description = "When someone asks."))

            val channel = manager.getNotificationChannel("action.location.locate")
            assertEquals("Locate now", channel.name.toString())
            assertEquals(NotificationManager.IMPORTANCE_LOW, channel.importance)
            assertNull(channel.sound)
            assertFalse(channel.shouldVibrate())
            assertNull(manager.getNotificationChannel("module.location"))
            assertEquals("action.location.locate", onlyShown().channelId)
            val tap = shadowOf(onlyShown().contentIntent).savedIntent
            assertEquals(NotificationTap(id = "p-1", link = "/location", action = "locate"), tap.notificationTap())
        }

    private fun onlyShown(): Notification = manager.activeNotifications.single().notification

    private fun payload(
        id: String = "n-1",
        namespace: String = "chat",
        title: String = "Anna",
        body: String = "Hi there",
        link: String = "/chat/room-1",
        tag: String = "chat:room-1",
    ) = PushPayload(v = PushPayload.VERSION, id = id, namespace = namespace, title = title, body = body, link = link, tag = tag)
}
