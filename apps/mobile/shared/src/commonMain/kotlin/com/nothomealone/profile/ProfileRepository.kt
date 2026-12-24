package com.nothomealone.profile

import com.nothomealone.api.models.GetOwnProfile200Response
import com.nothomealone.api.models.SetOwnAvatarRequest
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.calendar.data.CalendarQueries
import com.nothomealone.data.api.NotSignedInException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.data.upload.TusClient
import com.nothomealone.time.familyTimeZoneOf
import io.ktor.client.HttpClient
import io.ktor.client.request.patch
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.utils.io.ByteReadChannel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * The member's own profile (accounts-and-access 0013): loading it, its changes and its photo. Every change
 * loads the profile again, the calendar, so a new birthday shows on Today and in the calendar, and the session's
 * copy too, so the shell's avatar, name and language follow.
 */
interface ProfileRepository {
    /** The profile with the family's zone, loaded again on [refresh] and after every change. */
    val profile: Flow<LoadState<Profile>>

    suspend fun refresh()

    suspend fun change(change: ProfileChange)

    /** Uploads [jpeg] via tus and makes it the avatar; a refusal is the `avatar-unusable` problem. */
    suspend fun setPhoto(jpeg: ByteArray)

    suspend fun removePhoto()

    /**
     * Sends a new link to the address waiting to be confirmed (accounts-and-access 0027); the problems are
     * `no-pending-email`, `email-not-set`, `email-sending-failed` and `rate-limited`.
     */
    suspend fun sendEmailConfirmation()

    /** Deletes the member's own account, which signs them out everywhere. It needs a recent sign-in; the last admin is `last-admin`. */
    suspend fun deleteAccount()
}

class ApiProfileRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
    private val httpClient: HttpClient,
    private val tusClient: TusClient,
    private val authRepository: AuthRepository,
) : ProfileRepository {
    // Made once, so the screen collecting it again on recomposition doesn't load again after an error.
    override val profile: Flow<LoadState<Profile>> = queryCache.observe(ProfileQueries.PROFILE) { load() }

    override suspend fun refresh() = queryCache.refresh(ProfileQueries.PROFILE)

    override suspend fun change(change: ProfileChange) {
        // By hand, not the generated request: it leaves nulls out, and null is how a field goes back to the default.
        httpClient.patch(serverOrigin() + PROFILE_PATH) {
            contentType(ContentType.Application.Json)
            setBody(change.toJson())
        }
        changed()
    }

    override suspend fun setPhoto(jpeg: ByteArray) {
        // An avatar is small: one request, and a failed upload starts again from zero.
        val upload = tusClient.create(length = jpeg.size.toLong(), fileName = PHOTO_FILE_NAME, fileType = PHOTO_FILE_TYPE)
        val fileId =
            try {
                tusClient.append(upload.location, ByteReadChannel(jpeg))
            } catch (exception: Exception) {
                if (exception !is CancellationException) runCatching { tusClient.cancel(upload.location) }
                throw exception
            }
        signedInApi.api().setOwnAvatar(SetOwnAvatarRequest(fileId))
        changed()
    }

    override suspend fun removePhoto() {
        signedInApi.api().removeOwnAvatar()
        changed()
    }

    override suspend fun sendEmailConfirmation() {
        signedInApi.api().sendEmailConfirmation()
        changed()
    }

    override suspend fun deleteAccount() {
        signedInApi.api().deleteOwnAccount()
    }

    private suspend fun load(): Profile {
        val profile = signedInApi.api().getOwnProfile().body()
        return profile.toProfile(familyTimeZone())
    }

    /**
     * The family's zone from the session, as the web's profile form reads it: the family settings are a Parent's
     * to read, so a Child's profile would be refused.
     */
    private fun familyTimeZone(): String = familyTimeZoneOf(signedInSession().family.timeZone).id

    private suspend fun changed() {
        queryCache.invalidate(ProfileQueries.PROFILE)
        // No live event says a profile changed; the calendar's birthdays and events show it, as the web's profile.ts.
        queryCache.invalidate(CalendarQueries.ROOT)
        authRepository.refreshProfile()
    }

    private fun serverOrigin(): String = signedInSession().server.origin

    private fun signedInSession(): SessionState.SignedIn =
        authRepository.session.value as? SessionState.SignedIn ?: throw NotSignedInException()

    private companion object {
        const val PROFILE_PATH = "/api/v1/account/profile"
        const val PHOTO_FILE_NAME = "avatar.jpg"
        const val PHOTO_FILE_TYPE = "image/jpeg"
    }
}

object ProfileQueries {
    const val PROFILE = "profile"
}

internal fun ProfileChange.toJson(): JsonObject =
    buildJsonObject {
        when (val change = this@toJson) {
            is ProfileChange.DisplayName -> {
                put("displayName", change.displayName)
            }

            is ProfileChange.Colour -> {
                putMemberColour(change.colour)
            }

            is ProfileChange.Language -> {
                put("language", change.language)
            }

            is ProfileChange.TimeZone -> {
                put("timeZone", change.timeZone)
            }

            is ProfileChange.BirthdayChange -> {
                val birthday = change.birthday
                if (birthday == null) {
                    put("birthday", JsonNull)
                } else {
                    put(
                        "birthday",
                        buildJsonObject {
                            put("day", birthday.day)
                            put("month", birthday.month)
                            birthday.year?.let { put("year", it) }
                        },
                    )
                }
            }
        }
    }

private fun GetOwnProfile200Response.toProfile(familyTimeZone: String): Profile =
    Profile(
        username = username,
        displayName = displayName,
        colour = customColour ?: colour.value,
        avatarUrl = avatarUrl,
        email = email,
        pendingEmail = pendingEmail?.let { PendingEmail(address = it.address, linkExpiresAt = it.linkExpiresAt) },
        emailConfirmationAvailable = emailConfirmationAvailable,
        language = language?.value,
        timeZone = timeZone,
        familyTimeZone = familyTimeZone,
        birthday = birthday?.let { Birthday(day = it.day, month = it.month, year = it.year?.toInt()) },
        role = if (role == GetOwnProfile200Response.Role.parent) MemberRole.Parent else MemberRole.Child,
        isAdmin = isAdmin,
    )
