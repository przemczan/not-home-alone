package com.nothomealone.profile

import com.nothomealone.auth.MemberRole

/** The member's own profile (design 4.1), as `GET /api/v1/account/profile` answers it. */
data class Profile(
    val displayName: String,
    /** The member colour's name, one of [memberColours]. */
    val colour: String,
    /** Where the avatar photo downloads, as `/api/v1/files/<id>`; null shows the initials. */
    val avatarUrl: String?,
    /** Read-only here: changing it asks for the password, on the web. */
    val email: String?,
    /** The profile's language, one of the app's; null follows the instance's default. */
    val language: String?,
    /** An IANA zone, such as `Europe/Warsaw`; null follows [familyTimeZone]. */
    val timeZone: String?,
    val familyTimeZone: String,
    val birthday: Birthday?,
    val role: MemberRole,
)

/** A birthday: every member sees the day and month, and the age when there is a [year]. */
data class Birthday(
    val day: Int,
    /** 1 to 12. */
    val month: Int,
    val year: Int? = null,
)

/** The eight member colours, in the web's order; two members may share one. */
val memberColours: List<String> = listOf("red", "orange", "yellow", "green", "teal", "blue", "violet", "pink")

/** One change to the profile, each saved on its own (design 4.1). */
sealed interface ProfileChange {
    /** "Save changes". */
    data class NameAndColour(
        val displayName: String,
        val colour: String,
    ) : ProfileChange

    /** Null follows the instance's default. */
    data class Language(
        val language: String?,
    ) : ProfileChange

    /** Null follows the family's zone. */
    data class TimeZone(
        val timeZone: String?,
    ) : ProfileChange

    /** Null removes it. */
    data class BirthdayChange(
        val birthday: Birthday?,
    ) : ProfileChange
}
