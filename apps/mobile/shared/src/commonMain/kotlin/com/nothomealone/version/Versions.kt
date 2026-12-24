package com.nothomealone.version

import androidx.compose.runtime.Immutable
import com.nothomealone.auth.ApiMeta
import com.nothomealone.data.api.appApiVersions
import com.nothomealone.platform.AppInfo

/** A release and the newest API version it speaks, as the version prompts compare them. */
@Immutable
data class Versions(
    val release: String,
    val apiVersion: String,
)

/** This build's release and newest API version. */
fun AppInfo.versions(): Versions = Versions(release = versionName, apiVersion = appApiVersions.last())

/** The server's release and the newest API version it lists. */
fun ApiMeta.versions(): Versions = Versions(release = release, apiVersion = apiVersions.last().version)
