package com.nothomealone.files.upload

import android.app.Activity
import android.content.ClipData
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.LabeledIntent
import android.content.pm.PackageManager
import android.content.pm.ResolveInfo
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.ActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContract
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.nothomealone.chat.share.isOtherAppsContent
import com.nothomealone.files.CameraAnswer
import com.nothomealone.files.CaptureFiles
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_attach_camera_hint
import com.nothomealone.resources.chat_share_photo
import com.nothomealone.resources.chat_share_video
import com.nothomealone.resources.documents_mobile_files_camera
import org.jetbrains.compose.resources.stringResource

/**
 * The sources of a member's files on Android, none of which needs a permission of the app's own:
 *
 * - Camera: one chooser of every camera app's photo and video capture, "Photo" and "Video" by the app's
 *   icon (just the one when only one is there). Each capture writes into its own empty file in
 *   `cacheDir/chat-captures/`, through [SharedFileProvider], with a one-off write grant; once the
 *   camera app answers OK, whichever file it filled is the capture and the other is deleted. The files'
 *   addresses are kept as text, so they outlive the activity being recreated while the camera app is open.
 * - Photos and videos: Android's photo picker, several at once (the document picker where a phone has
 *   none, as in the F-Droid build).
 * - Files: the system file picker, several at once.
 *
 * With [FileKinds.PhotosAndPdfs] the camera takes photos only, and the two pickers offer no other kind.
 */
@Composable
actual fun rememberFilePicker(
    kinds: FileKinds,
    onPicked: (List<PickedFile>) -> Unit,
): FilePicker {
    val context = LocalContext.current
    val currentOnPicked by rememberUpdatedState(onPicked)
    var pendingPhoto by rememberSaveable { mutableStateOf<String?>(null) }
    var pendingVideo by rememberSaveable { mutableStateOf<String?>(null) }
    val labels =
        CaptureLabels(
            chooser =
                stringResource(
                    if (kinds == FileKinds.Any) Res.string.chat_attach_camera_hint else Res.string.documents_mobile_files_camera,
                ),
            photo = stringResource(Res.string.chat_share_photo),
            video = stringResource(Res.string.chat_share_video),
        )
    val currentLabels by rememberUpdatedState(labels)

    val camera =
        rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val pending = listOfNotNull(pendingPhoto, pendingVideo).map(Uri::parse)
            pendingPhoto = null
            pendingVideo = null
            captured(context, pending, result)?.let { currentOnPicked(listOf(it)) }
        }
    val media =
        rememberLauncherForActivityResult(remember(kinds) { PickFromGallery(kinds) }) { uris ->
            if (uris.isNotEmpty()) currentOnPicked(uris.map { PickedFile(it.toString()) })
        }
    val documents =
        rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
            if (uris.isNotEmpty()) currentOnPicked(uris.map { PickedFile(it.toString()) })
        }

    return remember(camera, media, documents, context, kinds) {
        object : FilePicker {
            override fun camera(): CameraAnswer {
                val packages = context.packageManager
                val photoApps = packages.activitiesFor(Intent(MediaStore.ACTION_IMAGE_CAPTURE))
                val videoApps = if (kinds == FileKinds.Any) packages.activitiesFor(Intent(MediaStore.ACTION_VIDEO_CAPTURE)) else emptyList()
                if (photoApps.isEmpty() && videoApps.isEmpty()) return CameraAnswer.None
                val photo = CaptureFiles.uriOf(context, CaptureFiles.newFile(context, "IMG", ".jpg"))
                val video = if (videoApps.isEmpty()) null else CaptureFiles.uriOf(context, CaptureFiles.newFile(context, "VID", ".mp4"))
                pendingPhoto = photo.toString()
                pendingVideo = video?.toString()
                val videoCaptures = if (video == null) emptyList() else videoApps.map { it to video }
                camera.launch(captureChooser(context, currentLabels, photoApps.map { it to photo }, videoCaptures))
                return CameraAnswer.Opened
            }

            override fun gallery(max: Int) {
                media.launch(max)
            }

            override fun files() {
                documents.launch(kinds.mediaTypes)
            }
        }
    }
}

private val FileKinds.mediaTypes: Array<String>
    get() =
        when (this) {
            FileKinds.Any -> arrayOf("*/*")
            FileKinds.PhotosAndPdfs -> arrayOf("image/*", "application/pdf")
        }

private const val GRANTS = Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION

/** What the camera chooser says: its title, and each capture's label under its camera app's icon. */
private class CaptureLabels(
    val chooser: String,
    val photo: String,
    val video: String,
)

/**
 * The camera apps' photo and video captures, each writing into its own file of ours: the one intent when
 * only one is there, else a chooser of them all. The chooser's own target, a photo capture, lists none of
 * its apps (they are excluded), so every choice is one of the labelled intents. Each app is granted both
 * files up front, as some chooser versions pass no grant on to the intents they start.
 */
private fun captureChooser(
    context: Context,
    labels: CaptureLabels,
    photoApps: List<Pair<ResolveInfo, Uri>>,
    videoApps: List<Pair<ResolveInfo, Uri>>,
): Intent {
    val captures =
        photoApps.map { (app, uri) -> captureIntent(MediaStore.ACTION_IMAGE_CAPTURE, app, uri) to labels.photo } +
            videoApps.map { (app, uri) -> captureIntent(MediaStore.ACTION_VIDEO_CAPTURE, app, uri) to labels.video }
    (photoApps + videoApps).forEach { (app, uri) -> context.grantUriPermission(app.activityInfo.packageName, uri, GRANTS) }
    captures.singleOrNull()?.let { (intent, _) -> return intent }
    val uris = (photoApps + videoApps).map { it.second }.distinct()
    val target = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
    return Intent.createChooser(target, labels.chooser).apply {
        putExtra(
            Intent.EXTRA_INITIAL_INTENTS,
            captures
                .map { (intent, label) -> LabeledIntent(intent, checkNotNull(intent.component).packageName, label, 0) }
                .toTypedArray(),
        )
        putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, photoApps.map { (app, _) -> app.componentName() }.toTypedArray())
        clipData = clipOf(uris)
        addFlags(GRANTS)
    }
}

/** [action] in [app], writing into [output], with the grant to write it. */
private fun captureIntent(
    action: String,
    app: ResolveInfo,
    output: Uri,
): Intent =
    Intent(action).apply {
        component = app.componentName()
        putExtra(MediaStore.EXTRA_OUTPUT, output)
        // The grant travels with the ClipData; EXTRA_OUTPUT alone grants nothing.
        clipData = clipOf(listOf(output))
        addFlags(GRANTS)
    }

private fun clipOf(uris: List<Uri>): ClipData =
    ClipData.newRawUri(null, uris.first()).apply { uris.drop(1).forEach { addItem(ClipData.Item(it)) } }

private fun ResolveInfo.componentName(): ComponentName = ComponentName(activityInfo.packageName, activityInfo.name)

/**
 * What the camera app took, from the [pending] files it was given: on OK, the first it filled, the others
 * deleted; else every one deleted. A camera app that wrote elsewhere and answered with its own URI gives that,
 * when it is another app's content, as a shared file must be.
 */
private fun captured(
    context: Context,
    pending: List<Uri>,
    result: ActivityResult,
): PickedFile? {
    pending.forEach { context.revokeUriPermission(it, GRANTS) }
    val ok = result.resultCode == Activity.RESULT_OK
    val taken = if (ok) pending.firstOrNull { (CaptureFiles.fileOf(context, it)?.length() ?: 0L) > 0L } else null
    pending.filter { it != taken }.forEach { CaptureFiles.fileOf(context, it)?.delete() }
    val answered = result.data?.data
    return when {
        taken != null -> PickedFile(taken.toString(), isCapture = true)
        ok && answered != null && isOtherAppsContent(answered, context.packageName) -> PickedFile(answered.toString())
        else -> null
    }
}

@Suppress("DEPRECATION")
private fun PackageManager.activitiesFor(intent: Intent): List<ResolveInfo> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_DEFAULT_ONLY.toLong()))
    } else {
        queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)
    }

/**
 * The photo picker for [kinds], up to the input's number of them: Android's own contract takes
 * its limit when made, and asks for more than one, so this one makes it per launch.
 */
private class PickFromGallery(
    kinds: FileKinds,
) : ActivityResultContract<Int, List<Uri>>() {
    private val request =
        PickVisualMediaRequest(
            when (kinds) {
                FileKinds.Any -> ActivityResultContracts.PickVisualMedia.ImageAndVideo
                FileKinds.PhotosAndPdfs -> ActivityResultContracts.PickVisualMedia.ImageOnly
            },
        )

    override fun createIntent(
        context: Context,
        input: Int,
    ): Intent =
        if (input > 1) {
            ActivityResultContracts.PickMultipleVisualMedia(input).createIntent(context, request)
        } else {
            ActivityResultContracts.PickVisualMedia().createIntent(context, request)
        }

    override fun parseResult(
        resultCode: Int,
        intent: Intent?,
    ): List<Uri> = ActivityResultContracts.PickMultipleVisualMedia().parseResult(resultCode, intent)
}
