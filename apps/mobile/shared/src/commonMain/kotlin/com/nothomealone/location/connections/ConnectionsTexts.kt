package com.nothomealone.location.connections

import androidx.compose.runtime.Composable
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.ToldOfPlace
import com.nothomealone.location.phone.joinNames
import com.nothomealone.location.sharing.CHILD_WITHOUT_CONTROL_PROBLEM
import com.nothomealone.location.sharing.SHARED_DEVICE_PROBLEM
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_connections_know_allow_failed
import com.nothomealone.resources.location_connections_know_asking
import com.nothomealone.resources.location_connections_know_at
import com.nothomealone.resources.location_connections_know_at_none
import com.nothomealone.resources.location_connections_know_at_none_of_others
import com.nothomealone.resources.location_connections_know_earlier_yes
import com.nothomealone.resources.location_connections_know_earlier_yes_child
import com.nothomealone.resources.location_connections_know_learn_no_place
import com.nothomealone.resources.location_connections_know_learn_place
import com.nothomealone.resources.location_connections_know_learn_places
import com.nothomealone.resources.location_connections_know_nobody_asks
import com.nothomealone.resources.location_connections_know_nobody_asks_off
import com.nothomealone.resources.location_connections_know_not_at_place
import com.nothomealone.resources.location_connections_know_not_precise
import com.nothomealone.resources.location_connections_know_now
import com.nothomealone.resources.location_connections_know_offer_learn_no_place
import com.nothomealone.resources.location_connections_know_offer_learn_place
import com.nothomealone.resources.location_connections_know_offer_learn_places
import com.nothomealone.resources.location_connections_know_offer_nobody_asks
import com.nothomealone.resources.location_connections_know_parent_decides
import com.nothomealone.resources.location_connections_know_pause_off
import com.nothomealone.resources.location_connections_know_still_know
import com.nothomealone.resources.location_connections_know_still_off
import com.nothomealone.resources.location_connections_know_still_on
import com.nothomealone.resources.location_connections_know_told
import com.nothomealone.resources.location_connections_know_told_always
import com.nothomealone.resources.location_connections_know_told_while_sharing
import com.nothomealone.resources.location_connections_know_unknown_no_place_body
import com.nothomealone.resources.location_phone_connections_shared_device
import com.nothomealone.resources.location_phone_connections_still_sends
import com.nothomealone.resources.location_phone_names_and
import com.nothomealone.resources.location_places_and_more
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** The most places a sentence names; of more, it names this many and counts the others. */
private const val NAMED_PLACES = 3

/**
 * Places in one sentence, their names as they were typed, so they follow a colon or stand alone: "Home, School",
 * "Home, School, Grandma's and 9 more".
 */
@Composable
internal fun placeNames(names: List<String>): String {
    val named = names.take(NAMED_PLACES).joinToString(", ")
    val others = names.size - NAMED_PLACES
    return if (others > 0) pluralStringResource(Res.plurals.location_places_and_more, others, named, others) else named
}

/** The connections that would know, as the language lists them. */
@Composable
internal fun connectionNames(choice: ConnectionsChoice): String =
    joinNames(choice.connections) { rest, last -> stringResource(Res.string.location_phone_names_and, rest, last) }

/** Which places connections learn of, and nothing beyond them. */
@Composable
internal fun learnText(choice: ConnectionsChoice): String =
    placesText(
        choice,
        none = Res.string.location_connections_know_learn_no_place,
        one = Res.string.location_connections_know_learn_place,
        several = Res.string.location_connections_know_learn_places,
    )

/** The offer's title of who would know: the connections that ask, or whatever is connected later. */
@Composable
internal fun offeredToText(choice: ConnectionsChoice): String =
    if (choice.connections.isEmpty()) stringResource(Res.string.location_connections_know_offer_nobody_asks) else connectionNames(choice)

/** [learnText] in the offer, with who else sees it there. */
@Composable
internal fun offerLearnText(choice: ConnectionsChoice): String =
    placesText(
        choice,
        none = Res.string.location_connections_know_offer_learn_no_place,
        one = Res.string.location_connections_know_offer_learn_place,
        several = Res.string.location_connections_know_offer_learn_places,
    )

@Composable
internal fun placesText(
    choice: ConnectionsChoice,
    none: StringResource,
    one: StringResource,
    several: StringResource,
): String {
    val names = choice.places.map { it.name }
    return when (names.size) {
        0 -> stringResource(none)
        1 -> stringResource(one, placeNames(names))
        else -> stringResource(several, placeNames(names))
    }
}

/** Who asks, and whether they are told while the member doesn't share; or that nothing asks. */
@Composable
internal fun toldText(choice: ConnectionsChoice): String {
    if (choice.connections.isEmpty()) {
        val covered = choice.mayKnow || choice.parentDecides
        return stringResource(
            if (covered) Res.string.location_connections_know_nobody_asks else Res.string.location_connections_know_nobody_asks_off,
        )
    }
    val text =
        when {
            !choice.mayKnow -> Res.string.location_connections_know_asking
            choice.parentDecides -> Res.string.location_connections_know_told
            choice.withoutSharing -> Res.string.location_connections_know_told_always
            else -> Res.string.location_connections_know_told_while_sharing
        }
    return stringResource(text, connectionNames(choice))
}

/** What connections are told now of a member whose position is known, "at Home"; null where it is told of no place. */
@Composable
internal fun toldNowText(choice: ConnectionsChoice): String? {
    val at = choice.placesTold(ToldOfPlace.At)
    val notAt = choice.placesTold(ToldOfPlace.NotAt)
    return when {
        at.isNotEmpty() -> stringResource(Res.string.location_connections_know_at, placeNames(at))
        notAt.isEmpty() -> null
        notAt.size < choice.places.size -> stringResource(Res.string.location_connections_know_at_none_of_others)
        notAt.size == 1 -> stringResource(Res.string.location_connections_know_not_at_place)
        else -> stringResource(Res.string.location_connections_know_at_none)
    }
}

/** What connections are told now, with the places the position isn't precise enough for; null while that isn't known. */
@Composable
internal fun toldNowNote(choice: ConnectionsChoice): String? {
    val unknown = choice.placesTold(ToldOfPlace.Unknown)
    val notPrecise =
        if (unknown.isEmpty()) {
            null
        } else {
            pluralStringResource(Res.plurals.location_connections_know_not_precise, unknown.size, placeNames(unknown))
        }
    val now = toldNowText(choice)?.let { "${stringResource(Res.string.location_connections_know_now)} $it" }
    return listOfNotNull(notPrecise, now).joinToString(" ").ifEmpty { null }
}

/** The names of the ticked places connections are told [told] of. */
internal fun ConnectionsChoice.placesTold(told: ToldOfPlace): List<String> = places.filter { it.told == told }.map { it.name }

/** What an earlier yes covers: a Child's may have been a Parent's, so it isn't called theirs. */
internal fun earlierYesText(isChild: Boolean): StringResource =
    if (isChild) Res.string.location_connections_know_earlier_yes_child else Res.string.location_connections_know_earlier_yes

/** What becomes of the choice while the member doesn't share, under its switch where they pause or stopped. */
internal fun whileNotSharingText(choice: ConnectionsChoice): StringResource =
    when {
        !choice.mayKnow -> Res.string.location_connections_know_pause_off
        choice.connections.isEmpty() -> Res.string.location_connections_know_nobody_asks
        choice.places.isEmpty() -> Res.string.location_connections_know_unknown_no_place_body
        choice.sendsWithoutSharing == true -> Res.string.location_phone_connections_still_sends
        else -> Res.string.location_connections_know_still_know
    }

/** Why a yes to the offer couldn't be saved. An earlier yes stays as it was, so "still on" would say the wrong thing. */
internal fun offerFailureText(
    failure: Exception,
    choice: ConnectionsChoice?,
): StringResource =
    if (choice == null || (choice.mayKnow && problemTypeOf(failure) !in explainedProblems)) {
        Res.string.location_connections_know_allow_failed
    } else {
        saveFailureText(failure, choice)
    }

private val explainedProblems = setOf(SHARED_DEVICE_PROBLEM, CHILD_WITHOUT_CONTROL_PROBLEM)

private fun problemTypeOf(failure: Exception): String? = (failure as? ApiProblemException)?.problem?.type

/** Why a change of [choice] couldn't be saved, and how it still is. */
internal fun saveFailureText(
    failure: Exception,
    choice: ConnectionsChoice,
): StringResource =
    when (problemTypeOf(failure)) {
        SHARED_DEVICE_PROBLEM -> Res.string.location_phone_connections_shared_device
        CHILD_WITHOUT_CONTROL_PROBLEM -> Res.string.location_connections_know_parent_decides
        else -> if (choice.mayKnow) Res.string.location_connections_know_still_on else Res.string.location_connections_know_still_off
    }
