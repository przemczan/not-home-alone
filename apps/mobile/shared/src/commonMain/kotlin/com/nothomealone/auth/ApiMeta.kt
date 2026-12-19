package com.nothomealone.auth

import kotlinx.serialization.Serializable

/**
 * `GET /api/meta`'s answer (packages/contracts/src/platform.ts). Kept apart from the generated client,
 * as the route sits outside every API version.
 */
@Serializable
data class ApiMeta(
    /** The versions the server speaks, oldest first. */
    val apiVersions: List<ApiMetaVersion>,
    /** The server's release, such as `1.4.2`. */
    val release: String,
    /**
     * Whether the server trusts the app's passkeys, so the app makes and offers them through Credential
     * Manager (docs/mobile-app/decisions/0025); an older server leaves it out.
     */
    val appPasskeys: Boolean = false,
)

@Serializable
data class ApiMetaVersion(
    /** Such as `v1`. */
    val version: String,
    /** The version's earliest retirement date, once a newer version exists. */
    val sunset: String? = null,
)
