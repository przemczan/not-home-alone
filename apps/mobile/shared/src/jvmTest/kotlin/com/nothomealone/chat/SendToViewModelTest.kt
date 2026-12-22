package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.BIRTHDAY
import com.nothomealone.chat.ChatStates.DM_TOMEK
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.ChatStates.GRANDMA
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.share.ShareInbox
import com.nothomealone.chat.share.SharedContent
import com.nothomealone.chat.ui.ChatNotice
import com.nothomealone.chat.ui.share.ChatAccess
import com.nothomealone.chat.ui.share.SendToViewModel
import com.nothomealone.chat.ui.share.chatAccessOf
import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.chat.upload.PickedFile
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.ui.mentions.MentionValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import java.io.IOException
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class SendToViewModelTest {
    private val repository = FakeChatRepository()
    private val drafts = ChatDrafts()
    private val queue = FakeUploadQueue()
    private val files = FakeUploadFileStore()
    private val inbox = ShareInbox()
    private val access = MutableStateFlow(ChatAccess.Allowed)

    private val photo = PickedFile("content://photos/IMG_2077.jpg")
    private val video = PickedFile("content://photos/VID_2078.mp4")

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun TestScope.model(): SendToViewModel {
        val model = SendToViewModel(inbox, repository, drafts, queue, files, access)
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    private fun TestScope.opened(model: SendToViewModel): List<String> {
        val opened = mutableListOf<String>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.opened.collect { opened += it } }
        return opened
    }

    private fun TestScope.notices(model: SendToViewModel): List<ChatNotice> {
        val notices = mutableListOf<ChatNotice>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.notices.collect { notices += it } }
        return notices
    }

    @Test
    fun theSharedFilesAreDescribedAndTheTextKept() =
        runTest {
            inbox.deliver(SharedContent(listOf(photo, video), "From the pool"))
            val model = model()

            val items = model.uiState.value.items!!
            assertEquals(listOf("IMG_2077.jpg", "VID_2078.mp4"), items.files.map { it.description.name })
            assertEquals(listOf("image/jpeg", "video/mp4"), items.files.map { it.description.mediaType })
            assertEquals("From the pool", items.text)
        }

    @Test
    fun theConversationsAreThoseTheMemberMayPostInGeneralFirstThenByLatestMessage() =
        runTest {
            val readOnly =
                ChatStates.conversation(
                    "c-read-only",
                    ConversationKind.FamilyRoom,
                    name = "News",
                    can = ChatStates.all.copy(post = false),
                )
            val closed = ChatStates.directMessage("c-dm-grandma", GRANDMA, closed = true)
            repository.conversationsState.value = LoadState.Content(ChatStates.conversations + readOnly + closed, LOADED_AT)
            inbox.deliver(SharedContent(listOf(photo), null))
            val model = model()

            val shown = (model.uiState.value.conversations as LoadState.Content).data
            assertEquals(ChatStates.listOrder, shown.map { it.id })
            assertEquals(ChatStates.members, model.uiState.value.members)
            assertEquals(ChatStates.ANNA, model.uiState.value.viewerId)
        }

    @Test
    fun sendIsOnOnceAConversationIsChosen() =
        runTest {
            inbox.deliver(SharedContent(listOf(photo), null))
            val model = model()
            assertFalse(model.uiState.value.canSend(""))

            model.onSelect(BIRTHDAY)

            assertEquals(BIRTHDAY, model.uiState.value.selected)
            assertTrue(model.uiState.value.canSend(""))
        }

    @Test
    fun filesAreQueuedWithTheMessageAsADraftThatSendsItselfThenTheConversationOpens() =
        runTest {
            inbox.deliver(SharedContent(listOf(photo, video), null))
            val model = model()
            val opened = opened(model)

            model.onSelect(GENERAL)
            model.onSend("  Pool photos  ")

            assertEquals(listOf("add $GENERAL ${photo.uri},${video.uri}"), queue.calls)
            assertEquals(ComposerDraft(value = MentionValue("Pool photos"), sendWhenUploaded = true), drafts.draftOf(GENERAL))
            assertEquals(emptyList(), repository.calls)
            assertNull(inbox.pending.value)
            assertEquals(listOf(GENERAL), opened)
        }

    @Test
    fun aConversationWithADraftOrFilesAlreadyWaitsForTheMembersOwnSend() =
        runTest {
            drafts.keep(BIRTHDAY, ComposerDraft(value = MentionValue("I'll bring the cake")))
            queue.trays.value = listOf(FakeUploadQueue.upload(DM_TOMEK, "u0", "plan.pdf", mediaType = "application/pdf"))
            inbox.deliver(SharedContent(listOf(photo), null))
            val model = model()

            model.onSelect(BIRTHDAY)
            model.onSend("And this")
            inbox.deliver(SharedContent(listOf(photo), null))
            model.onSelect(DM_TOMEK)
            model.onSend("")

            assertEquals(ComposerDraft(value = MentionValue("I'll bring the cake\nAnd this")), drafts.draftOf(BIRTHDAY))
            assertEquals(ComposerDraft(), drafts.draftOf(DM_TOMEK))
            assertEquals(listOf("add $BIRTHDAY ${photo.uri}", "add $DM_TOMEK ${photo.uri}"), queue.calls)
        }

    @Test
    fun aFullTrayTakesOnlyTheFilesItHasRoomForAndSaysSo() =
        runTest {
            queue.trays.value = (1 until MAX_FILES_PER_MESSAGE).map { FakeUploadQueue.upload(GENERAL, "u-$it", "IMG_$it.jpg") }
            inbox.deliver(SharedContent(listOf(photo, video), null))
            val model = model()
            val notices = notices(model)

            model.onSelect(GENERAL)
            model.onSend("")

            assertEquals(listOf("add $GENERAL ${photo.uri}"), queue.calls)
            assertEquals(listOf(ChatNotice.TooManyFiles(MAX_FILES_PER_MESSAGE)), notices)
        }

    @Test
    fun aTrayWithNoRoomAndNoTextKeepsTheShare() =
        runTest {
            queue.trays.value = (0 until MAX_FILES_PER_MESSAGE).map { FakeUploadQueue.upload(GENERAL, "u-$it", "IMG_$it.jpg") }
            inbox.deliver(SharedContent(listOf(photo), null))
            val model = model()
            val opened = opened(model)
            val notices = notices(model)

            model.onSelect(GENERAL)
            model.onSend("")

            assertEquals(emptyList(), queue.calls)
            assertEquals(listOf(ChatNotice.TooManyFiles(MAX_FILES_PER_MESSAGE)), notices)
            assertEquals(emptyList(), opened)
            assertEquals(listOf(photo), inbox.pending.value?.files)
            assertFalse(model.uiState.value.sending)
        }

    @Test
    fun textAloneIsPostedAtOnceThenTheConversationOpens() =
        runTest {
            inbox.deliver(SharedContent.of(emptyList(), "https://family.example/recipe")!!)
            val model = model()
            val opened = opened(model)
            assertEquals(
                "https://family.example/recipe",
                model.uiState.value.items
                    ?.text,
            )

            model.onSelect(DM_TOMEK)
            assertFalse(model.uiState.value.canSend("  "))
            model.onSend("For Sunday: https://family.example/recipe")

            assertEquals(listOf("postMessage $DM_TOMEK For Sunday: https://family.example/recipe"), repository.calls)
            assertEquals(emptyList(), queue.calls)
            assertNull(inbox.pending.value)
            assertEquals(listOf(DM_TOMEK), opened)
        }

    @Test
    fun aFailedPostKeepsTheShareAndSaysWhy() =
        runTest {
            repository.failure = IOException("offline")
            inbox.deliver(SharedContent.of(emptyList(), "Hello")!!)
            val model = model()
            val opened = opened(model)
            val notices = notices(model)

            model.onSelect(GENERAL)
            model.onSend("Hello")

            assertIs<ChatNotice.Failed>(notices.single())
            assertEquals(emptyList(), opened)
            assertEquals("Hello", inbox.pending.value?.text)
            assertFalse(model.uiState.value.sending)
        }

    @Test
    fun filesThatCantBeReadAreLeftOutAndTooManySaySo() =
        runTest {
            files.unreadable += video.uri
            inbox.deliver(SharedContent.of(List(MAX_FILES_PER_MESSAGE) { photo } + video, null)!!)
            val model = model()
            val notices = notices(model)

            assertEquals(
                MAX_FILES_PER_MESSAGE,
                model.uiState.value.items
                    ?.files
                    ?.size,
            )
            assertEquals(listOf(ChatNotice.TooManyFiles(MAX_FILES_PER_MESSAGE)), notices)

            inbox.deliver(SharedContent(listOf(photo, video), null))
            assertEquals(
                listOf(photo),
                model.uiState.value.items
                    ?.files
                    ?.map { it.file },
            )
            assertEquals(ChatNotice.SharedFilesNotUsable, notices.last())
        }

    @Test
    fun aFileThatCantBeCopiedSendsNothing() =
        runTest {
            queue.addFailure = IOException("gone")
            inbox.deliver(SharedContent(listOf(photo), null))
            val model = model()
            val opened = opened(model)
            val notices = notices(model)

            model.onSelect(GENERAL)
            model.onSend("Look")

            assertEquals(listOf(ChatNotice.SharedFilesNotUsable), notices)
            assertEquals(emptyList(), opened)
            assertEquals(ComposerDraft(), drafts.draftOf(GENERAL))
            assertEquals(listOf(photo), inbox.pending.value?.files)
        }

    @Test
    fun chatOffOrViewOnlyLeavesNowhereToSend() =
        runTest {
            access.value = ChatAccess.Unavailable
            inbox.deliver(SharedContent(listOf(photo), null))
            val model = model()

            model.onSelect(GENERAL)
            model.onSend("")

            assertEquals(ChatAccess.Unavailable, model.uiState.value.access)
            assertFalse(model.uiState.value.canSend(""))
            assertEquals(emptyList(), queue.calls)
        }

    @Test
    fun chatsAccessFollowsTheModulesAndThePermission() {
        val withChat = LoadState.Content(setOf(ModuleKeys.CHAT), LOADED_AT)
        val withoutChat = LoadState.Content(setOf(ModuleKeys.SHOPPING_LIST), LOADED_AT)

        assertEquals(ChatAccess.Checking, chatAccessOf(LoadState.Loading, null))
        assertEquals(ChatAccess.Allowed, chatAccessOf(withChat, ModulePermission.Edit))
        assertEquals(ChatAccess.Unavailable, chatAccessOf(withChat, ModulePermission.View))
        assertEquals(ChatAccess.Unavailable, chatAccessOf(withoutChat, null))
        assertEquals(ChatAccess.Checking, chatAccessOf(withChat, null))
        assertEquals(ChatAccess.Allowed, chatAccessOf(LoadState.Error(IOException()), null))
    }

    @Test
    fun closeDropsTheShareAndLeaves() =
        runTest {
            inbox.deliver(SharedContent(listOf(photo), "Hi"))
            val model = model()
            val leaves = mutableListOf<Unit>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { inbox.leaves.collect { leaves += it } }

            model.onClose()

            assertNull(inbox.pending.value)
            assertEquals(1, leaves.size)
            assertEquals(emptyList(), queue.calls)
            // What was shown stays until the screen goes.
            assertEquals(
                "Hi",
                model.uiState.value.items
                    ?.text,
            )
        }

    @Test
    fun theInboxKeepsAtMostAMessagesFilesAndNothingEmpty() {
        val many = List(MAX_FILES_PER_MESSAGE + 3) { PickedFile("content://photos/$it.jpg") }

        val content = SharedContent.of(many, "  ")!!

        assertEquals(MAX_FILES_PER_MESSAGE, content.files.size)
        assertEquals(3, content.leftOut)
        assertNull(content.text)
        assertNull(SharedContent.of(emptyList(), " "))
    }
}
