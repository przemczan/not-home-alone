package com.nothomealone.settings.notifications

import com.nothomealone.api.models.GetNotificationSettings200Response
import com.nothomealone.api.models.GetNotificationSettings200ResponseQuietHours
import com.nothomealone.api.models.SetNotificationTypeSettingRequest
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.settings.SettingsQueries
import kotlinx.coroutines.flow.Flow
import kotlinx.datetime.LocalTime

/**
 * The member's own notification settings: loading them, and saving a type's channels or the quiet hours.
 * Each change answers the whole settings, which take the cached copy's place.
 */
interface NotificationSettingsRepository {
    val settings: Flow<LoadState<NotificationSettings>>

    suspend fun refresh()

    /**
     * Throws the `notification-type-not-found` problem for a type the member may no longer receive, and the
     * `notification-email-unavailable` problem when [email] is on but email can't be sent to the member now.
     */
    suspend fun setType(
        type: String,
        inApp: Boolean,
        push: Boolean,
        email: Boolean,
    )

    /** Throws the `validation-failed` problem when From and To are the same time. */
    suspend fun setQuietHours(quietHours: QuietHours)
}

class ApiNotificationSettingsRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
) : NotificationSettingsRepository {
    // Made once, so the screen collecting it again on recomposition doesn't load again after an error.
    override val settings: Flow<LoadState<NotificationSettings>> =
        queryCache.observe(SettingsQueries.NOTIFICATIONS) {
            signedInApi
                .api()
                .getNotificationSettings()
                .body()
                .toNotificationSettings()
        }

    override suspend fun refresh() = queryCache.refresh(SettingsQueries.NOTIFICATIONS)

    override suspend fun setType(
        type: String,
        inApp: Boolean,
        push: Boolean,
        email: Boolean,
    ) {
        val request = SetNotificationTypeSettingRequest(inApp = inApp, push = push, email = email)
        val answer = signedInApi.api().setNotificationTypeSetting(type, request)
        queryCache.put(SettingsQueries.NOTIFICATIONS, answer.body().toNotificationSettings())
    }

    override suspend fun setQuietHours(quietHours: QuietHours) {
        val request =
            GetNotificationSettings200ResponseQuietHours(
                enabled = quietHours.enabled,
                from = quietHours.from.toTimeOfDay(),
                to = quietHours.to.toTimeOfDay(),
            )
        val answer = signedInApi.api().setQuietHours(request)
        queryCache.put(SettingsQueries.NOTIFICATIONS, answer.body().toNotificationSettings())
    }
}

internal fun GetNotificationSettings200Response.toNotificationSettings(): NotificationSettings =
    NotificationSettings(
        timeZone = timeZone,
        quietHours =
            QuietHours(
                enabled = quietHours.enabled,
                from = LocalTime.parse(quietHours.from),
                to = LocalTime.parse(quietHours.to),
            ),
        emailAvailability =
            when (emailAvailability) {
                GetNotificationSettings200Response.EmailAvailability.available -> EmailAvailability.Available
                GetNotificationSettings200Response.EmailAvailability.emailMinusNotMinusSet -> EmailAvailability.EmailNotSet
                GetNotificationSettings200Response.EmailAvailability.noMinusConfirmedMinusEmail -> EmailAvailability.NoConfirmedEmail
            },
        types =
            types.map {
                NotificationTypeSetting(
                    type = it.type,
                    moduleKey = it.moduleKey,
                    namespace = it.namespace,
                    labelKey = it.labelKey,
                    inApp = it.inApp,
                    push = it.push,
                    email = it.email,
                    emailOffered = it.emailOffered,
                )
            },
    )
