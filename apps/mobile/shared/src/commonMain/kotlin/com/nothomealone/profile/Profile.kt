package com.nothomealone.profile

import com.nothomealone.auth.MemberRole
import com.nothomealone.ui.theme.Rgb
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.put
import kotlin.time.Instant

/** The member's own profile (design 4.1), as `GET /api/v1/account/profile` answers it. */
data class Profile(
    val username: String,
    val displayName: String,
    /** The member colour: one of [memberColours] by name, or a `#rrggbb` they picked. */
    val colour: String,
    /** Where the avatar photo downloads, as `/api/v1/files/<id>`; null shows the initials. */
    val avatarUrl: String?,
    /** The confirmed email, which emails go to; changing it asks for a recent sign-in, on the web. */
    val email: String?,
    /** An address waiting to be confirmed (accounts-and-access 0027); nothing is sent to it until then. */
    val pendingEmail: PendingEmail?,
    /** Whether a mail server is set up, so a confirmation link can be sent. */
    val emailConfirmationAvailable: Boolean,
    /** The profile's language, one of the app's; null follows the instance's default. */
    val language: String?,
    /** An IANA zone, such as `Europe/Warsaw`; null follows [familyTimeZone]. */
    val timeZone: String?,
    val familyTimeZone: String,
    val birthday: Birthday?,
    val role: MemberRole,
    val isAdmin: Boolean,
)

/** An address waiting to be confirmed, and until when its last link works; null when none was sent. */
data class PendingEmail(
    val address: String,
    val linkExpiresAt: Instant?,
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

/**
 * Puts the member colour [colour] into a profile change's body as the API takes it: one of [memberColours] as
 * `colour`, which clears a custom colour on the server, and a picked `#rrggbb` as `customColour`, in lowercase.
 */
internal fun JsonObjectBuilder.putMemberColour(colour: String) {
    val custom = Rgb.parse(colour)
    if (custom == null) put("colour", colour) else put("customColour", custom.toHex())
}

/** One change to the profile, each saved on its own (design 4.1). */
sealed interface ProfileChange {
    data class DisplayName(
        val displayName: String,
    ) : ProfileChange

    /** One of [memberColours] by name, or a `#rrggbb`. */
    data class Colour(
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
