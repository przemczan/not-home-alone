package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.BIRTHDAY
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageFileKind
import com.nothomealone.chat.data.MessageJumps
import com.nothomealone.chat.ui.ChatNotice
import com.nothomealone.chat.ui.ConversationViewModel
import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.data.cache.LoadState
import com.nothomealone.files.FakeFileTransfers
import com.nothomealone.files.SaveOutcome
import com.nothomealone.files.upload.FakeUploadQueue
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.UploadState
import com.nothomealone.ui.mentions.MentionRange
import com.nothomealone.ui.mentions.MentionValue
import com.nothomealone.ui.mentions.mentionToken
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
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
class ConversationViewModelTest {
    private val repository = FakeChatRepository()
    private val drafts = ChatDrafts()
    private val uploadQueue = FakeUploadQueue()
    private val fileTransfers = FakeFileTransfers()
    private val messageJumps = MessageJumps()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun TestScope.model(conversationId: String = GENERAL): ConversationViewModel {
        val model =
            ConversationFixture.viewModel(
                scope = CoroutineScope(backgroundScope.coroutineContext + UnconfinedTestDispatcher(testScheduler)),
                repository = repository,
                conversationId = conversationId,
                drafts = drafts,
                uploadQueue = uploadQueue,
                fileTransfers = fileTransfers,
                messageJumps = messageJumps,
            )
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        // Every visit reads the conversation again first, so a cached copy doesn't place "New messages".
        assertEquals("refreshConversation $conversationId", repository.calls.last())
        repository.calls.clear()
        return model
    }

    private fun updateGeneral(change: (Conversation) -> Conversation) =
        repository.conversationState(GENERAL).update { (it as LoadState.Content).copy(data = change(it.data)) }

    private fun addMessage(message: Message) =
        repository.messagesState(GENERAL).update { state ->
            val loaded = (state as LoadState.Content).data
            state.copy(data = loaded.copy(messages = loaded.messages + message))
        }

    private fun message(id: String) = ChatStates.message(id, TOMEK, "Later", "2026-12-16T09:30:00Z")

    private val g5 get() = ChatStates.generalMessages[4]
    private val g1 get() = ChatStates.generalMessages[0]

    @Test
    fun newMessagesStaysWhereItFirstWasForTheVisit() =
        runTest {
            updateGeneral { it.copy(firstUnreadMessageId = "g6", lastReadMessageId = "g5") }
            val model = model()
            assertEquals("g6", model.uiState.value.newMessagesFrom)
            assertTrue(model.uiState.value.anchorFixed)

            // Read since, and a live message arrives: the line stays above g6.
            updateGeneral { it.copy(firstUnreadMessageId = "g7", lastReadMessageId = "g6") }
            addMessage(message("g7"))

            assertEquals("g6", model.uiState.value.newMessagesFrom)
        }

    @Test
    fun anUnknownAuthorLoadsTheMembersAgainOnceAndIsNamed() =
        runTest {
            val zofia = ChatStates.member("00000000-0000-4000-8000-000000000009", "Zofia", "blue")
            val ghost = "00000000-0000-4000-8000-00000000000a"
            val model = model()

            // An author the server doesn't list either loads the members again once, however often they write.
            addMessage(ChatStates.message("g7", ghost, "Boo", "2026-12-16T09:30:00Z"))
            addMessage(ChatStates.message("g8", ghost, "Boo again", "2026-12-16T09:31:00Z"))
            assertEquals(listOf("reloadMembers"), repository.calls)

            // Zofia joined while a members-changed event was missed: her message loads them again, naming her.
            repository.serverMembers = ChatStates.members + zofia
            addMessage(ChatStates.message("g9", zofia.id, "Hi all", "2026-12-16T09:32:00Z"))
            assertEquals(listOf("reloadMembers", "reloadMembers"), repository.calls)
            assertTrue(zofia in model.uiState.value.members)
        }

    @Test
    fun aCachedCopyPlacesNoLineAndMarksNothingReadUntilTheConversationIsReadAgain() =
        runTest {
            val listed = repository.conversationState(GENERAL).value as LoadState.Content
            repository.conversationState(GENERAL).value = LoadState.Loading
            val model = model()
            model.onResumed()

            // From an earlier visit, everything read.
            repository.conversationState(GENERAL).value =
                listed.copy(data = listed.data.copy(firstUnreadMessageId = null, lastReadMessageId = "g6"))
            assertFalse(model.uiState.value.anchorFixed)
            assertEquals(emptyList(), repository.calls)

            // Read again: g6 arrived since.
            repository.conversationState(GENERAL).value =
                LoadState.Content(listed.data.copy(firstUnreadMessageId = "g6", lastReadMessageId = "g5"), ChatStates.NOW)
            assertEquals("g6", model.uiState.value.newMessagesFrom)
            assertEquals(listOf("markRead $GENERAL g6"), repository.calls)
        }

    @Test
    fun theNewestMessageIsMarkedReadOnlyWhileTheScreenIsInFront() =
        runTest {
            updateGeneral { it.copy(lastReadMessageId = "g5", firstUnreadMessageId = "g6") }
            val model = model()
            assertEquals(emptyList(), repository.calls)

            model.onResumed()
            assertEquals(listOf("markRead $GENERAL g6"), repository.calls)

            // Read up to the newest already: nothing more.
            repository.calls.clear()
            addMessage(message("g7"))
            assertEquals(listOf("markRead $GENERAL g7"), repository.calls)

            model.onPaused()
            addMessage(message("g8"))
            assertEquals(listOf("markRead $GENERAL g7"), repository.calls)
            model.onResumed()
            assertEquals(listOf("markRead $GENERAL g7", "markRead $GENERAL g8"), repository.calls)
        }

    @Test
    fun loadingOlderAsksForOneMorePageWhileThereAreOlderOnes() =
        runTest {
            val model = model()
            model.loadOlder()
            assertEquals(emptyList(), repository.calls)

            repository.messagesState(GENERAL).value =
                LoadState.Content(ConversationMessages(ChatStates.generalMessages, hasOlder = true), LOADED_AT)
            model.loadOlder()

            assertEquals(listOf("refreshMessages $GENERAL"), repository.calls)
            assertEquals(2, repository.pagesAsked[GENERAL])
        }

    @Test
    fun onTheWayBackToOneMessageTwiceAsManyPagesAreAskedForEachTime() =
        runTest {
            repository.messagesState(GENERAL).value =
                LoadState.Content(ConversationMessages(ChatStates.generalMessages, hasOlder = true), LOADED_AT)
            val model = model()

            repeat(3) { model.loadOlder(far = true) }

            assertEquals(8, repository.pagesAsked[GENERAL])
        }

    @Test
    fun aMessageAnotherScreenAskedForIsShownUntilTaken() =
        runTest {
            messageJumps.ask(GENERAL, "g1")
            val model = model()
            assertEquals("g1", model.uiState.value.requestedMessageId)

            model.onRequestTaken("g1")

            assertNull(model.uiState.value.requestedMessageId)
        }

    @Test
    fun pickedFilesGoAsTheReplyAndLeaveTheTypedTextToTheMember() =
        runTest {
            val model = model()
            model.onReply(g1)
            model.onValueChange(MentionValue("Half-written"))

            model.onPicked(listOf(PickedFile("content://picked/IMG_2041.jpg")))
            uploadQueue.setState("u1", UploadState.Uploaded("file-u1"))

            assertEquals("postMessage $GENERAL  reply=g1 files=file-u1", repository.calls.last())
            assertEquals(ComposerDraft(MentionValue("Half-written")), model.draft.value)
        }

    @Test
    fun filesPastTenAndFilesThatCantBeCopiedComeBackAsNotices() =
        runTest {
            val model = model()
            model.onPicked(List(MAX_FILES_PER_MESSAGE + 1) { PickedFile("content://picked/a$it.jpg") })
            assertEquals(ChatNotice.TooManyFiles(MAX_FILES_PER_MESSAGE), model.notices.first())

            uploadQueue.trays.value = emptyList()
            uploadQueue.addFailure = IOException()
            model.onPicked(listOf(PickedFile("content://picked/gone.pdf")))
            assertEquals(ChatNotice.FilesNotUsable, model.notices.first())
        }

    @Test
    fun sendPostsTheStoredTextAsAReplyAndClearsTheDraft() =
        runTest {
            val model = model()
            model.onReply(g1)
            model.onValueChange(MentionValue("Yes @Tomek ", listOf(MentionRange(4, 10, TOMEK))))
            assertEquals("sendTyping $GENERAL", repository.calls.single())

            model.onSend()

            assertEquals("postMessage $GENERAL Yes ${mentionToken(TOMEK)} reply=g1", repository.calls.last())
            assertTrue(model.draft.value.isEmpty)
            assertTrue(drafts.draftOf(GENERAL).isEmpty)
        }

    @Test
    fun editPutsTheTextBackUnderTheEditStripAndSendSavesIt() =
        runTest {
            val model = model()
            model.onReply(g1)
            model.onEdit(g5) { "Anna" }
            assertEquals("Sure, after 16:00", model.draft.value.value.text)
            assertEquals(g5, model.draft.value.editing)
            assertNull(model.draft.value.replyTo)

            model.onValueChange(MentionValue("Sure, after 17:00"))
            model.onSend()

            assertEquals("editMessage $GENERAL g5 Sure, after 17:00", repository.calls.last())
            // The reply set before the edit comes back.
            assertEquals(ComposerDraft(replyTo = g1), model.draft.value)
        }

    @Test
    fun cancellingAnEditGivesBackWhatWasTypedBefore() =
        runTest {
            val model = model()
            model.onValueChange(MentionValue("Half-written"))
            model.onEdit(g5) { "Anna" }
            model.onEdit(g1) { "Anna" }
            assertEquals(g1, model.draft.value.editing)

            model.onCancelEdit()

            assertEquals(ComposerDraft(MentionValue("Half-written")), model.draft.value)
            assertEquals(ComposerDraft(MentionValue("Half-written")), drafts.draftOf(GENERAL))
        }

    @Test
    fun theDraftIsKeptPerConversation() =
        runTest {
            model().apply {
                onValueChange(MentionValue("Half-written"))
                onReply(g1)
            }

            val again = model()
            assertEquals("Half-written", again.draft.value.value.text)
            assertEquals(g1, again.draft.value.replyTo)
            assertTrue(model(BIRTHDAY).draft.value.isEmpty)

            again.onCancelReply()
            assertEquals("Half-written", drafts.draftOf(GENERAL).value.text)
            assertNull(drafts.draftOf(GENERAL).replyTo)
        }

    @Test
    fun aFailedSendGivesTheDraftBackWithANotice() =
        runTest {
            val model = model()
            repository.failure = IOException()
            model.onValueChange(MentionValue("Hello"))

            model.onSend()

            assertEquals("Hello", model.draft.value.value.text)
            assertIs<ChatNotice.Failed>(model.notices.first())
        }

    @Test
    fun reactionsPinsAndDeletesGoToTheServer() =
        runTest {
            val model = model()
            val g2 = ChatStates.generalMessages[1]
            val g3 = ChatStates.generalMessages[2]

            model.onToggleReaction(g2, "👍")
            model.onToggleReaction(g2, "❤️")
            model.onTogglePin(g3)
            model.onTogglePin(g2)
            model.onDelete(g5)

            assertEquals(
                listOf(
                    "setReaction $GENERAL g2 👍 true",
                    "setReaction $GENERAL g2 ❤️ true",
                    "setPinned $GENERAL g3 false",
                    "setPinned $GENERAL g2 true",
                    "deleteMessage $GENERAL g5",
                ),
                repository.calls,
            )
            // Anna gave 👍 once the fake applied it; a second tap takes it back.
            val given = (model.uiState.value.messages as LoadState.Content).data.messages[1]
            assertTrue(ANNA in given.reactions.first { it.emoji == "👍" }.memberIds)
            model.onToggleReaction(given, "👍")
            assertEquals("setReaction $GENERAL g2 👍 false", repository.calls.last())
        }

    @Test
    fun aDownloadSavesTheOriginalOnceAndSaysWhereItWent() =
        runTest {
            val model = model()
            val file = ChatStates.file("f9", "timetable.pdf", MessageFileKind.File, "application/pdf")
            fileTransfers.hold = CompletableDeferred()

            model.downloads.onDownload(file)
            assertEquals(setOf("f9"), model.uiState.value.saving)
            // A second tap while it is saved saves it once.
            model.downloads.onDownload(file)
            fileTransfers.hold?.complete(Unit)

            assertEquals(ChatNotice.Saved(inDownloads = true), model.notices.first())
            assertEquals(listOf(file.url), fileTransfers.saved)
            assertEquals(emptySet(), model.uiState.value.saving)
        }

    @Test
    fun aSaveWhereTheMemberChoseSaysSoAndAClosedDialogSaysNothing() =
        runTest {
            val model = model()
            val file = ChatStates.file("f9", "timetable.pdf", MessageFileKind.File, "application/pdf")

            fileTransfers.outcome = SaveOutcome.Cancelled
            model.downloads.onDownload(file)
            fileTransfers.outcome = SaveOutcome.ChosenPlace
            model.downloads.onDownload(file)

            assertEquals(ChatNotice.Saved(inDownloads = false), model.notices.first())
        }

    @Test
    fun aFailedDownloadSaysTheFileCouldNotBeSaved() =
        runTest {
            val model = model()
            fileTransfers.failure = IOException()

            model.downloads.onDownload(ChatStates.file("f9", "timetable.pdf", MessageFileKind.File, "application/pdf"))

            assertEquals(ChatNotice.SaveFailed, model.notices.first())
            assertEquals(emptySet(), model.uiState.value.saving)
        }

    @Test
    fun shareHandsOverTheDisplayCopy() =
        runTest {
            val model = model()
            val photo = ChatStates.photo("f9", "IMG_2041.jpg")

            model.downloads.onShare(photo)

            assertEquals(listOf(photo.displayUrl), fileTransfers.shared)
        }
}
