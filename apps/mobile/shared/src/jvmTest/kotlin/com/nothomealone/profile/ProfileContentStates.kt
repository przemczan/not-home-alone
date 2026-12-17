package com.nothomealone.profile

import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import kotlin.time.Instant

/** Profiles and screen states the profile's UI tests and screenshots draw. */
internal object ProfileContentStates {
    /** Anna, a Parent without a photo, with her own language, time zone and birthday. */
    val anna =
        Profile(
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
        )

    /** Ola, a Child following the family's language and zone, without a photo yet. */
    val ola =
        Profile(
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
