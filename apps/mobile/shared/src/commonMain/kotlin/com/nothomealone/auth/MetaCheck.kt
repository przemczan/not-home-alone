package com.nothomealone.auth

import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.appApiVersions
import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/**
 * Asks a server's public `GET /api/meta` whether it is a NotHomeAlone server this app can talk to, before
 * the browser opens and at every start (docs/mobile-app/decisions/0016 and 0018, architecture 0014).
 */
class MetaCheck(
    private val httpClient: HttpClient,
    private val appVersions: List<String> = appApiVersions,
) {
    suspend fun check(server: ServerAddress): MetaVerdict {
        val body =
            try {
                httpClient.get("${server.origin}/api/meta").bodyAsText()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: ApiProblemException) {
                return MetaVerdict.NotNotHomeAlone
            } catch (error: Exception) {
                return if (isUntrustedCertificate(error)) MetaVerdict.UntrustedCertificate else MetaVerdict.Unreachable
            }
        val meta = parse(body) ?: return MetaVerdict.NotNotHomeAlone
        return verdictFor(meta)
    }

    private fun verdictFor(meta: ApiMeta): MetaVerdict {
        val serverVersions = meta.apiVersions.map { it.version }
        return when {
            serverVersions.any { it in appVersions } -> MetaVerdict.Ok(meta)
            serverVersions.newest() > appVersions.newest() -> MetaVerdict.AppTooOld(meta)
            else -> MetaVerdict.ServerTooOld(meta)
        }
    }

    private fun parse(body: String): ApiMeta? =
        try {
            json.decodeFromString<ApiMeta>(body).takeIf { meta -> meta.apiVersions.isNotEmpty() }
        } catch (_: SerializationException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }

    private companion object {
        // Fields a later server adds don't stop an older app.
        val json = Json { ignoreUnknownKeys = true }

        /** The highest number of versions named `v<number>`, as `/api/meta` names them. */
        fun List<String>.newest(): Int = maxOf { it.removePrefix("v").toIntOrNull() ?: 0 }
    }
}

/** What `/api/meta` said about a server. */
sealed interface MetaVerdict {
    /** The server and the app share an API version. */
    data class Ok(
        val meta: ApiMeta,
    ) : MetaVerdict

    /** No version in common, and the server's are newer: the app must be updated (design 12.1). */
    data class AppTooOld(
        val meta: ApiMeta,
    ) : MetaVerdict

    /** No version in common, and the server's are older: the server must be updated (design 12.2). */
    data class ServerTooOld(
        val meta: ApiMeta,
    ) : MetaVerdict

    /** No answer at all: a wrong address, or no connection. */
    data object Unreachable : MetaVerdict

    /** An answer, but not a NotHomeAlone server's: an error status or a body that isn't `/api/meta`'s. */
    data object NotNotHomeAlone : MetaVerdict

    /** The phone doesn't trust the server's certificate. */
    data object UntrustedCertificate : MetaVerdict
}

/** Whether [error] means the TLS handshake failed on the server's certificate. */
internal expect fun isUntrustedCertificate(error: Throwable): Boolean
