package com.nothomealone.location.setup

import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_crosshair
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.location_phone_iphone_always
import com.nothomealone.resources.location_phone_iphone_choose_body
import com.nothomealone.resources.location_phone_iphone_connections_without_body
import com.nothomealone.resources.location_phone_iphone_disclosure
import com.nothomealone.resources.location_phone_iphone_in_sight_body
import com.nothomealone.resources.location_phone_iphone_keep_open_body
import com.nothomealone.resources.location_phone_iphone_keep_open_title
import com.nothomealone.resources.location_phone_iphone_locate_body
import com.nothomealone.resources.location_phone_iphone_locate_title
import com.nothomealone.resources.location_phone_iphone_location_lead
import com.nothomealone.resources.location_phone_iphone_location_off_hint
import com.nothomealone.resources.location_phone_iphone_notice_body
import com.nothomealone.resources.location_phone_iphone_own_reminders_lead
import com.nothomealone.resources.location_phone_iphone_own_reminders_without_body
import com.nothomealone.resources.location_phone_iphone_without_body
import com.nothomealone.resources.location_phone_may_stop_location_off_hint
import com.nothomealone.resources.location_phone_notice_body
import com.nothomealone.resources.location_phone_setup_background_allow_all_the_time
import com.nothomealone.resources.location_phone_setup_background_choose_body
import com.nothomealone.resources.location_phone_setup_background_disclosure
import com.nothomealone.resources.location_phone_setup_background_without_body
import com.nothomealone.resources.location_phone_setup_connections_without_body
import com.nothomealone.resources.location_phone_setup_location_in_sight_body
import com.nothomealone.resources.location_phone_setup_location_lead
import com.nothomealone.resources.location_phone_setup_own_reminders_without_body
import com.nothomealone.resources.location_phone_turn_on_asks_next_body
import com.nothomealone.resources.location_phone_turn_on_asks_next_body_iphone
import com.nothomealone.resources.location_phone_turn_on_without_body
import com.nothomealone.resources.location_phone_turn_on_without_body_iphone
import com.nothomealone.resources.location_reminders_offer_in_sight_body
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/**
 * What the phone's set-up says that differs between Android and iOS: who asks, what the setting is called, how the
 * member sees that location is used, and what the platform can't do. [PhoneSetup] gives the platform's, so no screen
 * checks which one it runs on.
 */
class SetupWords(
    /** What location is used for with the app closed, before the platform first asks for location; null where it needn't say so yet. */
    val locationDisclosure: StringResource?,
    val locationLead: StringResource,
    val locationInSight: StringResource,
    val ownRemindersLead: StringResource,
    val ownRemindersInSight: StringResource,
    /** That the platform asks next, before the facts about connections; null where only the facts are said. */
    val connectionsLead: StringResource?,
    /** What to choose when the platform asks for location. */
    val asksNext: StringResource,
    /** What location is used for with the app closed, before the platform asks for it. */
    val backgroundDisclosure: StringResource,
    /** The option to choose for location with the app closed, where the platform doesn't name it itself. */
    val backgroundOption: StringResource,
    val backgroundChoose: StringResource,
    val withoutBackground: StringResource,
    val ownRemindersWithoutBackground: StringResource,
    val connectionsWithoutBackground: StringResource,
    val everyUseWithoutBackground: StringResource,
    /** What the platform can't do with the app closed, which the member should know. */
    val backgroundLimits: List<SetupLimit>,
    /** How to switch the phone's location on. */
    val locationOffHint: StringResource,
    /** The one-time notice of a Child whose Parents see them, with the Parents' names. */
    val noticeBody: StringResource,
)

/** One thing the platform can't do: a row of the background step. */
class SetupLimit(
    val icon: DrawableResource,
    val title: StringResource,
    val body: StringResource,
)

val androidSetupWords =
    SetupWords(
        // Google Play's prominent disclosure, word for word (docs/location/play-submission.md#the-disclosure-screen). It
        // wants it before the first location prompt, not only before the background one.
        locationDisclosure = Res.string.location_phone_setup_background_disclosure,
        locationLead = Res.string.location_phone_setup_location_lead,
        locationInSight = Res.string.location_phone_setup_location_in_sight_body,
        ownRemindersLead = Res.string.location_phone_setup_location_lead,
        ownRemindersInSight = Res.string.location_reminders_offer_in_sight_body,
        connectionsLead = Res.string.location_phone_setup_location_lead,
        asksNext = Res.string.location_phone_turn_on_asks_next_body,
        backgroundDisclosure = Res.string.location_phone_setup_background_disclosure,
        backgroundOption = Res.string.location_phone_setup_background_allow_all_the_time,
        backgroundChoose = Res.string.location_phone_setup_background_choose_body,
        withoutBackground = Res.string.location_phone_setup_background_without_body,
        ownRemindersWithoutBackground = Res.string.location_phone_setup_own_reminders_without_body,
        connectionsWithoutBackground = Res.string.location_phone_setup_connections_without_body,
        everyUseWithoutBackground = Res.string.location_phone_turn_on_without_body,
        backgroundLimits = emptyList(),
        locationOffHint = Res.string.location_phone_may_stop_location_off_hint,
        noticeBody = Res.string.location_phone_notice_body,
    )

/** docs/mobile-app/decisions/0038. */
val iphoneSetupWords =
    SetupWords(
        locationDisclosure = null,
        locationLead = Res.string.location_phone_iphone_location_lead,
        locationInSight = Res.string.location_phone_iphone_in_sight_body,
        ownRemindersLead = Res.string.location_phone_iphone_own_reminders_lead,
        ownRemindersInSight = Res.string.location_phone_iphone_in_sight_body,
        connectionsLead = null,
        asksNext = Res.string.location_phone_turn_on_asks_next_body_iphone,
        backgroundDisclosure = Res.string.location_phone_iphone_disclosure,
        backgroundOption = Res.string.location_phone_iphone_always,
        backgroundChoose = Res.string.location_phone_iphone_choose_body,
        withoutBackground = Res.string.location_phone_iphone_without_body,
        ownRemindersWithoutBackground = Res.string.location_phone_iphone_own_reminders_without_body,
        connectionsWithoutBackground = Res.string.location_phone_iphone_connections_without_body,
        everyUseWithoutBackground = Res.string.location_phone_turn_on_without_body_iphone,
        backgroundLimits =
            listOf(
                SetupLimit(
                    Res.drawable.ic_smartphone,
                    Res.string.location_phone_iphone_keep_open_title,
                    Res.string.location_phone_iphone_keep_open_body,
                ),
                SetupLimit(
                    Res.drawable.ic_crosshair,
                    Res.string.location_phone_iphone_locate_title,
                    Res.string.location_phone_iphone_locate_body,
                ),
            ),
        locationOffHint = Res.string.location_phone_iphone_location_off_hint,
        noticeBody = Res.string.location_phone_iphone_notice_body,
    )
