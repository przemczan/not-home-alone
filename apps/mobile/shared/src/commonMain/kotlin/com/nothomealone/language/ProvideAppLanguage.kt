package com.nothomealone.language

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.server
import io.ktor.client.HttpClient
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import org.koin.compose.koinInject

/** The instance's default language (`GET /api/v1/instance`), which a profile with none follows. */
class InstanceLanguage(
    private val queryCache: QueryCache,
    private val httpClient: HttpClient,
) {
    /** The default language of [server]; null until it has loaded, and while it can't be. */
    fun defaultLanguage(server: ServerAddress): Flow<String?> =
        queryCache
            .observe("instance/${server.host}") {
                DefaultApi(server.origin, httpClient)
                    .getInstance()
                    .body()
                    .defaultLanguage.value
            }.map { state -> (state as? LoadState.Content)?.data }
}

/**
 * Shows [content] in the language [resolveAppLanguage] picks: the phone's choice, the profile's, then the
 * instance's, following each as it changes. The instance is asked only when neither of the others is set.
 */
@Composable
fun ProvideAppLanguage(
    appLanguage: AppLanguage = koinInject(),
    authRepository: AuthRepository = koinInject(),
    instanceLanguage: InstanceLanguage = koinInject(),
    content: @Composable () -> Unit,
) {
    val phoneLanguage by appLanguage.phoneLanguage.collectAsStateWithLifecycle(null)
    val session by authRepository.session.collectAsStateWithLifecycle()
    val memberLanguage = (session as? SessionState.SignedIn)?.member?.language
    val server = session.server
    val needsInstance = resolveAppLanguage(phoneLanguage, memberLanguage, null) == null
    val instanceFlow =
        remember(server, needsInstance) {
            if (server != null && needsInstance) instanceLanguage.defaultLanguage(server) else flowOf(null)
        }
    val instanceDefault by instanceFlow.collectAsStateWithLifecycle(null)

    val scope = rememberCoroutineScope()
    LifecycleResumeEffect(appLanguage) {
        val sync = scope.launch { appLanguage.syncFromSystem() }
        onPauseOrDispose { sync.cancel() }
    }
    AppLanguageEnvironment(language = resolveAppLanguage(phoneLanguage, memberLanguage, instanceDefault), content = content)
}

/**
 * Looks [content]'s string resources up in [language], or in the system's language when null, keeping every
 * screen's state. Compose resources read the language from the platform's default locale while composing,
 * so this sets it, then changes a static local, which recomposes everything under it without skipping.
 */
@Composable
fun AppLanguageEnvironment(
    language: String?,
    content: @Composable () -> Unit,
) {
    // In composition, not in an effect: the content composed next must already read the new locale. Android
    // resets the default on a configuration change, so it is set again on every composition.
    useDefaultLanguage(language)
    CompositionLocalProvider(LocalAppLanguage provides language, content = content)
}

/** The language [AppLanguageEnvironment] shows; null for the system's. */
val LocalAppLanguage = staticCompositionLocalOf<String?> { null }

/** Makes [language] the platform's default locale, or the system's when null. */
@Composable
internal expect fun useDefaultLanguage(language: String?)
