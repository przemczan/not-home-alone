package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.data.StopTypingOnPost
import com.nothomealone.chat.data.TYPING_SHOWN
import com.nothomealone.chat.data.TypingStore
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Duration.Companion.milliseconds

/** Who shows as typing (design 7.2's typing line), in virtual time. */
@OptIn(ExperimentalCoroutinesApi::class)
class TypingStoreTest {
    @Test
    fun aMemberShowsForTypingShownAfterTheirLastEventThenGoes() =
        runTest {
            val store = TypingStore(backgroundScope)

            store.noteTyping(GENERAL, TOMEK)
            store.noteTyping(GENERAL, OLA)
            assertEquals(listOf(TOMEK, OLA), store.typingIn(GENERAL, ANNA).first())

            advanceTimeBy(TYPING_SHOWN - 1.milliseconds)
            // Tomek types again: shown on from now.
            store.noteTyping(GENERAL, TOMEK)
            advanceTimeBy(2.milliseconds)
            runCurrent()
            assertEquals(listOf(TOMEK), store.typingIn(GENERAL, ANNA).first())

            advanceTimeBy(TYPING_SHOWN)
            runCurrent()
            assertEquals(emptyList(), store.typingIn(GENERAL, ANNA).first())
        }

    @Test
    fun theViewerIsNeverShownTyping() =
        runTest {
            val store = TypingStore(backgroundScope)

            store.noteTyping(GENERAL, ANNA)
            store.noteTyping(GENERAL, TOMEK)

            assertEquals(listOf(TOMEK), store.typingIn(GENERAL, ANNA).first())
            assertEquals(listOf(ANNA, TOMEK), store.typingIn(GENERAL, OLA).first())
        }

    @Test
    fun aMessageArrivingTakesItsAuthorOffButTheFirstLoadDoesNot() =
        runTest {
            val store = TypingStore(backgroundScope)
            val stop = StopTypingOnPost(GENERAL, store)
            val first = ChatStates.generalMessages.take(2)
            store.noteTyping(GENERAL, TOMEK)

            stop.onMessages(first)
            assertEquals(listOf(TOMEK), store.typingIn(GENERAL, ANNA).first())

            stop.onMessages(first + ChatStates.generalMessages[2])
            assertEquals(emptyList(), store.typingIn(GENERAL, ANNA).first())
        }
}
