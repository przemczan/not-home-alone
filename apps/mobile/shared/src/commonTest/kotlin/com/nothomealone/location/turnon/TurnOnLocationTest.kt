package com.nothomealone.location.turnon

import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.LocationSwitch
import com.nothomealone.location.data.LocationSwitchChange
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.data.TemporaryShare
import com.nothomealone.location.data.TickedPlace
import com.nothomealone.location.sharing.YourSharing
import com.nothomealone.location.turnon.TurnOnChoice.Earlier
import com.nothomealone.location.turnon.TurnOnChoice.Nobody
import com.nothomealone.location.turnon.TurnOnChoice.Only
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFails
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.hours

/** docs/location/decisions/0012-one-location-switch.md#turning-on */
class TurnOnLocationTest {
    private val until = LocationStates.NOW + 2.hours
    private val running = TemporaryShare("running", listOf("m5"), LocationStates.NOW, until)
    private val off =
        LocationStates.annasSharing.copy(
            location = LocationSwitch.Off,
            stopped = true,
            pausedUntil = null,
            shareWith = listOf("m3"),
            temporaryShares = listOf(running),
        )
    private val paused = off.copy(location = LocationSwitch.Paused, stopped = false, pausedUntil = until)
    private val nobody = off.copy(shareWith = emptyList(), temporaryShares = emptyList())

    private val share = TurnOnFor.Share(listOf("m2"), until)

    private fun question(
        turnOnFor: TurnOnFor,
        settings: SharingSettings,
    ) = TurnOnQuestion(
        turnOnFor,
        YourSharing(
            me = LocationStates.annaSignedIn,
            settings = settings,
            others = LocationStates.family.filter { it.id != "m1" },
            canEdit = true,
            now = LocationStates.NOW,
        ),
    )

    @Test
    fun whoIsPickedFirstDependsOnWhereItIsTurnedOnFrom() {
        val reminder = TurnOnFor.Reminder("Buy milk")
        val checkIn = TurnOnFor.CheckIn(listOf("m3"))
        val expected =
            listOf(
                Triple(TurnOnFor.Switch, off, listOf(Earlier, Nobody) to Earlier),
                Triple(TurnOnFor.Switch, nobody, listOf(Nobody) to Nobody),
                Triple(TurnOnFor.Person("m2"), off, listOf(Earlier, Only, Nobody) to Earlier),
                Triple(TurnOnFor.Person("m2"), nobody, listOf(Only, Nobody) to Only),
                Triple(share, off, listOf(Only, Earlier, Nobody) to Only),
                Triple(share, paused, listOf(Earlier, Only, Nobody) to Earlier),
                Triple(reminder, off, listOf(Earlier, Nobody) to Nobody),
                Triple(TurnOnFor.Integrations, off, listOf(Earlier, Nobody) to Nobody),
                Triple(checkIn, off, listOf(Earlier, Nobody) to Nobody),
                Triple(checkIn, paused, listOf(Earlier, Nobody) to Earlier),
            )

        expected.forEach { (turnOnFor, settings, answer) ->
            val question = question(turnOnFor, settings)
            assertEquals(answer, question.choices to question.pickedFirst, "$turnOnFor while ${settings.location}")
        }
    }

    @Test
    fun eachChoiceNamesExactlyWhoWillSeeTheMember() {
        val person = question(TurnOnFor.Person("m2"), off)

        assertEquals(WhoWillSee(listOf("m2", "m3"), listOf("running")), person.whoWillSee(Earlier))
        assertEquals(WhoWillSee(listOf("m2")), person.whoWillSee(Only))
        assertFalse(person.whoWillSee(Nobody).someone)
        assertEquals(WhoWillSee(startsShare = true), question(share, off).whoWillSee(Only))
    }

    @Test
    fun anOlderYesToIntegrationsNeedsSomeoneToSeeTheMember() {
        val older =
            ConnectionsChoice(
                mayKnow = true,
                withoutSharing = false,
                parentDecides = false,
                connections = listOf("Home Assistant"),
                places = listOf(TickedPlace("Home")),
                unknownBecause = null,
            )
        val question = question(TurnOnFor.Switch, off).copy(integrations = older)

        assertTrue(question.usesWhen(someoneSees = true).integrations)
        assertFalse(question.usesWhen(someoneSees = false).integrations)
        assertTrue(question.copy(integrations = older.copy(withoutSharing = true)).usesWhen(someoneSees = false).integrations)
    }

    @Test
    fun theShareForAWhileStartsBeforeTheSwitchWhichKeepsIt() =
        runTest {
            val repository = FakeLocationRepository(sharing = off)

            TurnOnLocation(repository).turnOn(share, question(share, off).whoWillSee(Only))

            assertEquals(
                listOf(
                    "shareForAWhile m2 until $until",
                    "changeSwitch ${LocationSwitchChange.On(shareWith = emptyList(), temporaryShareIds = listOf("s1"))}",
                ),
                repository.calls,
            )
        }

    @Test
    fun theShareGoesAgainWhenLocationDoesNotTurnOn() =
        runTest {
            val repository = FakeLocationRepository(sharing = off)
            val offline = IllegalStateException("offline")
            repository.switchFailure = offline

            val failure = assertFails { TurnOnLocation(repository).turnOn(share, WhoWillSee(startsShare = true)) }

            assertEquals(offline.message, failure.message)
            assertEquals("endTemporaryShare s1", repository.calls.last())
        }

    @Test
    fun turningOnForIntegrationsSaysYesToThemWithIt() =
        runTest {
            val repository = FakeLocationRepository(sharing = off)

            TurnOnLocation(repository).turnOn(TurnOnFor.Integrations, WhoWillSee())

            assertEquals(
                listOf("changeSwitch ${LocationSwitchChange.On(emptyList(), emptyList(), integrationsMayKnow = true)}"),
                repository.calls,
            )
        }
}
