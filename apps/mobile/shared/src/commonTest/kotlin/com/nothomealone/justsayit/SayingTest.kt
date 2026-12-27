package com.nothomealone.justsayit

import com.nothomealone.modules.Suggestion
import com.nothomealone.modules.SuggestionSlot
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

private const val SENTENCE = "buy milk, take out the bins"

class SayingTest {
    private val repository = FakeJustSayItRepository()
    private val givenBack = mutableListOf<String>()
    private val said = mutableListOf<List<String>>()
    private val things = mutableListOf<FakeThing>()

    @Test
    fun aSentenceHasACommaOrMoreThanThreeWords() {
        assertTrue(readsAsSentence("milk, bread"))
        assertTrue(readsAsSentence("dentist on Monday  morning"))
        assertFalse(readsAsSentence(" Milk for Ola "))
    }

    @Test
    fun onlyWhatIsKeptIsAddedAndWhatFailedStays() =
        runTest {
            val saying = suggested("Milk", "Bread", "Bins")
            things[1].refused = true
            saying.suggested().suggested[2].leftOut = true

            saying.add()
            runCurrent()

            val left = saying.suggested()
            assertEquals(listOf("Bread", "Bins"), left.suggested.map { it.thing.title })
            assertEquals(listOf("Milk"), left.added)
            assertFalse(left.adding)
            assertEquals(0, things[2].tries)

            things[1].refused = false
            saying.add()
            runCurrent()

            assertNull(saying.step)
            assertEquals(listOf(listOf("Milk", "Bread")), said)
            assertEquals(1, things[0].tries)
            assertEquals(emptyList(), givenBack)
        }

    @Test
    fun closingGivesTheSentenceBackOnlyWhileNothingWasAdded() =
        runTest {
            suggested("Milk").close()
            assertEquals(listOf(SENTENCE), givenBack)

            val saying = suggested("Bread", "Bins")
            things.last().refused = true
            saying.add()
            runCurrent()
            saying.close()
            runCurrent()

            assertNull(saying.step)
            assertEquals(listOf(SENTENCE), givenBack)
            assertEquals(listOf(listOf("Bread")), said)
        }

    @Test
    fun stoppingEndsTheCall() =
        runTest {
            val saying = saying()
            saying.say(SENTENCE, SentenceReceiver.Claude)
            runCurrent()
            assertEquals(SayingStep.Reading(SENTENCE, SentenceReceiver.Claude), saying.step)

            saying.close()
            repository.answer.complete(listOf(task("Milk")))
            runCurrent()

            assertNull(saying.step)
            assertEquals(listOf(SENTENCE), givenBack)
        }

    @Test
    fun aFailureGivesTheSentenceBackWithWhy() =
        runTest {
            val saying = saying()
            repository.answer.completeExceptionally(SayingFailedException(SayingFailure.TooManyTries))
            saying.say(SENTENCE, SentenceReceiver.Claude)
            runCurrent()

            assertEquals(SayingStep.Failed(SENTENCE, SayingFailure.TooManyTries), saying.step)
            assertEquals(listOf(SENTENCE), givenBack)
        }

    private fun TestScope.saying() =
        Saying(
            repository = repository,
            slots = listOf(SuggestionSlot { suggestion -> FakeThing((suggestion as Suggestion.Task).title).also(things::add) }),
            scope = backgroundScope,
            giveBack = { givenBack += it },
            onAdded = { said += it },
        )

    private fun TestScope.suggested(vararg titles: String): Saying {
        repository.answer = CompletableDeferred(titles.map(::task))
        return saying().also {
            it.say(SENTENCE, SentenceReceiver.Claude)
            runCurrent()
        }
    }

    private fun Saying.suggested() = assertIs<SayingStep.Suggested>(step)
}

private fun task(title: String) = Suggestion.Task(title, dueDate = null, dueTime = null, person = null)
