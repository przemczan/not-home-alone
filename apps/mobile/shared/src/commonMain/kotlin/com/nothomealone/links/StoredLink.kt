package com.nothomealone.links

/**
 * A link to another module's item as it is sent and stored (docs/modules/decisions/0008): the item's module's
 * key, such as `notes`, and the item's id in it. The server resolves it for each reader ([ResolvedLink]).
 */
data class StoredLink(
    val module: String,
    val itemId: String,
)
