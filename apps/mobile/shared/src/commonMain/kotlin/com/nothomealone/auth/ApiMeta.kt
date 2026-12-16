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
)

@Serializable
data class ApiMetaVersion(
    /** Such as `v1`. */
    val version: String,
    /** The version's earliest retirement date, once a newer version exists. */
    val sunset: String? = null,
)
