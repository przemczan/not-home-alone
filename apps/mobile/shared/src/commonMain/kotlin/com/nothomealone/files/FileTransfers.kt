package com.nothomealone.files

/**
 * The family's files leaving the app: an original saved on the phone, an image handed to another app, or a
 * PDF opened in one. Each streams through the app's HTTP client with the bearer token, never through the
 * generated API (docs/mobile-app/decisions/0005); the platform module gives the phone's.
 */
interface FileTransfers {
    /**
     * Saves the file at [url], the original, under [name] where the member keeps downloads. Throws when it
     * can't be downloaded or written; whatever was written by then is removed.
     */
    suspend fun save(
        url: String,
        name: String,
        mediaType: String,
    ): SaveOutcome

    /**
     * Downloads the file at [url], an image's display copy, into the app's cache, and opens the system's
     * share sheet with it under [name]. Throws when it can't be downloaded.
     */
    suspend fun share(
        url: String,
        name: String,
    )

    /**
     * Downloads the file at [url] into the app's cache and opens it in the phone's app for [mediaType]; false when it
     * has none. The copy is deleted once the member comes back. Throws when it can't be downloaded.
     */
    suspend fun open(
        url: String,
        name: String,
        mediaType: String,
    ): Boolean

    /** Deletes the copies [open] made: when the app starts, and when the member loses sight of what they are of. */
    suspend fun deleteOpened()
}

/** Where [FileTransfers.save] put the file. */
enum class SaveOutcome {
    /** In the phone's Downloads. */
    Downloads,

    /** Where the member chose in the system's save dialog: on iOS, and on Android 8 and 9, which have no Downloads to write to. */
    ChosenPlace,

    /** The member closed the save dialog: nothing was saved. */
    Cancelled,
}
