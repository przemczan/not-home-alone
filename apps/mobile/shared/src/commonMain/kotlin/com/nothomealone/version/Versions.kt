package com.nothomealone.version

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.auth.ApiMeta
import com.nothomealone.data.api.appApiVersions
import com.nothomealone.platform.AppInfo
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_version_server
import com.nothomealone.resources.mobile_version_this_app
import com.nothomealone.resources.mobile_version_versions
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** A release and the newest API version it speaks, as design 12.1 and 12.2 compare them. */
@Immutable
data class Versions(
    val release: String,
    val apiVersion: String,
)

/** This build's release and newest API version. */
fun AppInfo.versions(): Versions = Versions(release = versionName, apiVersion = appApiVersions.last())

/** The server's release and the newest API version it lists. */
fun ApiMeta.versions(): Versions = Versions(release = release, apiVersion = apiVersions.last().version)

/** The app's and the server's [Versions] in mono, the server's left out while no check has answered. */
@Composable
internal fun VersionsCard(
    app: Versions,
    server: Versions?,
    modifier: Modifier = Modifier,
) {
    Card(modifier = modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
        ) {
            VersionsRow(label = stringResource(Res.string.mobile_version_this_app), versions = app)
            if (server != null) VersionsRow(label = stringResource(Res.string.mobile_version_server), versions = server)
        }
    }
}

@Composable
private fun VersionsRow(
    label: String,
    versions: Versions,
) {
    // Read as one item: "This app, 1.0.0 · API v1".
    Row(
        modifier = Modifier.semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
    ) {
        Text(
            text = label,
            style = NhaTheme.typography.mono,
            color = NhaTheme.colors.subtleForeground,
            modifier = Modifier.weight(LABEL_WEIGHT),
        )
        Text(
            text = stringResource(Res.string.mobile_version_versions, versions.release, versions.apiVersion),
            style = NhaTheme.typography.mono,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.weight(VALUE_WEIGHT),
        )
    }
}

// The design's grid sizes the label column to its text; a fixed share keeps both rows aligned.
private const val LABEL_WEIGHT = 0.4f
private const val VALUE_WEIGHT = 0.6f
