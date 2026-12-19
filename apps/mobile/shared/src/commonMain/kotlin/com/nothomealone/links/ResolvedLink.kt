package com.nothomealone.links

/**
 * A link to another module's item as the member sees it now (docs/modules/decisions/0008 and 0017): the server
 * resolves it for each reader, so it never holds a title the member may not see.
 */
sealed interface ResolvedLink {
    /** The item's module's key, such as `notes`. */
    val moduleKey: String

    /** The member may open the item, at [path], a path of the app such as `/notes/<id>`. */
    data class Available(
        override val moduleKey: String,
        val itemId: String,
        /** The item's title as it is now; empty when it has none, which shows "Untitled". */
        val title: String,
        val path: String,
    ) : ResolvedLink

    /** The item's module is switched off; the link works again once it is back on. */
    data class SwitchedOff(
        override val moduleKey: String,
    ) : ResolvedLink

    /** The item is gone, private to someone else, or the member has no permission on its module. */
    data class NotAvailable(
        override val moduleKey: String,
    ) : ResolvedLink

    companion object {
        /**
         * An available link as it may be shown: one whose path isn't a path of the app (the server checks it
         * too) is shown as not available, never as a link, as the web's module-link.tsx does.
         */
        fun available(
            moduleKey: String,
            itemId: String,
            title: String,
            path: String,
        ): ResolvedLink = if (AppLink.parse(path) == null) NotAvailable(moduleKey) else Available(moduleKey, itemId, title, path)
    }
}
