package com.nothomealone.settings.notifications

import com.nothomealone.notifications.TextLookup
import com.nothomealone.notifications.lookUpText
import com.nothomealone.notifications.resourceNameOf
import com.nothomealone.resources.Res
import com.nothomealone.resources.allStringResources
import org.jetbrains.compose.resources.StringResource

/**
 * A type's name on the settings page: its `labelKey` in its `namespace`, as the web's i18next reads it;
 * null for a type the app has no text for, as from a server newer than the app.
 */
internal fun typeLabel(
    namespace: String,
    labelKey: String,
    strings: Map<String, StringResource> = Res.allStringResources,
): StringResource? = (lookUpText(namespace, labelKey, emptyMap(), strings = strings) as? TextLookup.Single)?.resource

/** A module's name, as the web titles its group by the module's `name` key; null for a module the app doesn't know. */
internal fun moduleName(
    moduleKey: String,
    strings: Map<String, StringResource> = Res.allStringResources,
): StringResource? = strings[resourceNameOf(moduleKey, MODULE_NAME_KEY)]

private const val MODULE_NAME_KEY = "name"
