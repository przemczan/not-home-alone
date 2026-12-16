package com.nothomealone.auth

import kotlin.jvm.JvmInline

/**
 * The family server's address: its host, with a port when it isn't 443. The app speaks to it over https
 * only, so the scheme is never kept (docs/mobile-app/decisions/0016).
 */
@JvmInline
value class ServerAddress private constructor(
    val host: String,
) {
    /** The server's origin, which every API path is relative to. */
    val origin: String get() = "https://$host"

    override fun toString(): String = host

    companion object {
        private const val HTTPS = "https://"
        private const val HTTP = "http://"
        private val hostPattern =
            Regex("""^(\[[0-9a-f:.]+]|[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*)(:[0-9]{1,5})?$""")

        /**
         * Reads what the member typed or pasted: `https://` is implied, and a path, query, fragment or
         * spaces are dropped, so a pasted full address gives its host.
         */
        fun parse(typed: String): ServerAddressInput {
            val trimmed = typed.filterNot { it.isWhitespace() }
            if (trimmed.startsWith(HTTP, ignoreCase = true)) return ServerAddressInput.NeedsHttps
            val withoutScheme = if (trimmed.startsWith(HTTPS, ignoreCase = true)) trimmed.drop(HTTPS.length) else trimmed
            val host =
                withoutScheme
                    .substringBefore('/')
                    .substringBefore('?')
                    .substringBefore('#')
                    .substringAfterLast('@')
                    .lowercase()
                    .removeSuffix(".")
                    .removeSuffix(":443")
            return when {
                host.isEmpty() -> ServerAddressInput.Empty
                hostPattern.matches(host) -> ServerAddressInput.Valid(ServerAddress(host))
                else -> ServerAddressInput.Invalid
            }
        }

        /** The address the app kept, as [host] was saved. */
        fun fromSaved(host: String): ServerAddress? = (parse(host) as? ServerAddressInput.Valid)?.address
    }
}

/** What the server address field holds. */
sealed interface ServerAddressInput {
    data class Valid(
        val address: ServerAddress,
    ) : ServerAddressInput

    /** Nothing typed yet. */
    data object Empty : ServerAddressInput

    /** An `http://` address: the app signs in only over a secure connection. */
    data object NeedsHttps : ServerAddressInput

    /** Not a host name at all, such as one with a character no host has. */
    data object Invalid : ServerAddressInput
}
