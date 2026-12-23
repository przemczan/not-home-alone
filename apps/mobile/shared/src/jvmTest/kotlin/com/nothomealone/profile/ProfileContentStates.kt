package com.nothomealone.profile

import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/** Profiles and screen states the profile's UI tests and screenshots draw. */
internal object ProfileContentStates {
    /** The design's moment: 09:41 in Warsaw, where the phone is too. */
    val clock = ProfileClock(now = Instant.parse("2026-12-16T08:41:00Z"), zone = TimeZone.of("Europe/Warsaw"))

    /** Anna, a Parent without a photo, with her own language, time zone and birthday. */
    val anna =
        Profile(
            username = "anna",
            displayName = "Anna Nowak",
            colour = "teal",
            avatarUrl = null,
            email = "anna@nowak.family",
            pendingEmail = null,
            emailConfirmationAvailable = true,
            language = "en",
            timeZone = "Europe/Warsaw",
            familyTimeZone = "Europe/Warsaw",
            birthday = Birthday(day = 3, month = 5),
            role = MemberRole.Parent,
            isAdmin = true,
        )

    /** Ola, a Child following the family's language and zone, without a photo yet. */
    val ola =
        Profile(
            username = "ola",
            displayName = "Ola Nowak",
            colour = "pink",
            avatarUrl = null,
            email = null,
            pendingEmail = null,
            emailConfirmationAvailable = true,
            language = null,
            timeZone = null,
            familyTimeZone = "Europe/Warsaw",
            birthday = null,
            role = MemberRole.Child,
            isAdmin = false,
        )

    /** Anna changing her email to one not confirmed yet, before its first link. */
    val annaPending = anna.copy(pendingEmail = PendingEmail("anna.nowak@example.com", linkExpiresAt = null))

    /** Anna with a link to the new address sent, which works until the next evening. */
    val annaLinkSent = anna.copy(pendingEmail = PendingEmail("anna.nowak@example.com", Instant.parse("2026-12-16T20:10:00Z")))

    fun loaded(
        profile: Profile,
        progress: ProfileProgress = ProfileProgress(),
    ): ProfileUiState =
        ProfileUiState(
            profile = LoadState.Content(profile, Instant.parse("2026-12-15T09:30:00Z")),
            progress = progress,
            serverOrigin = "https://home.nowak.family",
        )
}
