package com.nothomealone.chat.files

/**
 * A message's files leaving the app (design 7.7): an original saved on the phone, or an image handed to
 * another app. Each streams through the app's HTTP client with the bearer token, never through the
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
}

/** Where [FileTransfers.save] put the file. */
enum class SaveOutcome {
    /** In the phone's Downloads. */
    Downloads,

    /** Where the member chose in the system's save dialog, as Android 8 and 9 have no Downloads to write to. */
    ChosenPlace,

    /** The member closed the save dialog: nothing was saved. */
    Cancelled,
}
