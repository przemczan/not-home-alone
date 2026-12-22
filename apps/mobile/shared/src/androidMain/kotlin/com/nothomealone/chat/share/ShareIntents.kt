package com.nothomealone.chat.share

import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.core.content.IntentCompat
import com.nothomealone.chat.upload.PickedFile

/**
 * What another app shares with [Intent.ACTION_SEND] or [Intent.ACTION_SEND_MULTIPLE] (design 7.8), null for
 * any other intent or one with nothing usable: the files of `EXTRA_STREAM`, one or a list, and of the
 * intent's ClipData, which some apps fill instead, and the text of `EXTRA_TEXT`.
 *
 * Only `content://` files of other apps are taken, as [isOtherAppsContent] says.
 */
fun sharedContentOf(
    intent: Intent,
    ownPackage: String,
): SharedContent? {
    val streams =
        when (intent.action) {
            Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
            else -> return null
        }
    val clip = intent.clipData
    val clipped = if (clip == null) emptyList() else (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri }
    val files =
        (streams + clipped)
            .filterNotNull()
            .filter { isOtherAppsContent(it, ownPackage) }
            .map { it.toString() }
            .distinct()
            .map(::PickedFile)
    return SharedContent.of(files, intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString())
}

/**
 * Whether [uri] is a `content://` file of another app's, the only kind the app takes from one. A `file://`
 * path, or a content URI of the app's own providers, could make the app read and send its own private
 * files, such as its database, so neither is; [ownPackage] is the app's package, which its providers'
 * authorities start with.
 */
fun isOtherAppsContent(
    uri: Uri,
    ownPackage: String,
): Boolean = uri.scheme == ContentResolver.SCHEME_CONTENT && !isOwn(uri.authority, ownPackage)

/** Whether [authority] is one of the app's own providers', or missing. */
private fun isOwn(
    authority: String?,
    ownPackage: String,
): Boolean = authority == null || authority == ownPackage || authority.startsWith("$ownPackage.")

/** [content] for the activity's saved state, which [sharedContentFrom] reads back. */
fun sharedContentBundle(content: SharedContent): Bundle =
    Bundle().apply {
        putStringArrayList(FILES, ArrayList(content.files.map { it.uri }))
        putString(TEXT, content.text)
        putInt(LEFT_OUT, content.leftOut)
    }

/** The share [sharedContentBundle] kept. */
fun sharedContentFrom(bundle: Bundle): SharedContent =
    SharedContent(
        files = bundle.getStringArrayList(FILES).orEmpty().map(::PickedFile),
        text = bundle.getString(TEXT),
        leftOut = bundle.getInt(LEFT_OUT),
    )

private const val FILES = "files"
private const val TEXT = "text"
private const val LEFT_OUT = "leftOut"
