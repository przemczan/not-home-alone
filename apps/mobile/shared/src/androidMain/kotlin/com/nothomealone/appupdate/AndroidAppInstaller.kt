package com.nothomealone.appupdate

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import com.nothomealone.platform.ShownActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.io.files.Path
import java.io.File
import kotlin.coroutines.resume

/**
 * Installs over the app with a PackageInstaller session (docs/mobile-app/decisions/0026). Android asks the
 * member to confirm, from the activity on screen, and answers through a broadcast only this app receives.
 * The permission, REQUEST_INSTALL_PACKAGES, is in the fdroid flavor's manifest only.
 */
class AndroidAppInstaller(
    private val context: Context,
    private val shownActivity: ShownActivity,
) : AppInstaller {
    override fun mayInstall(): Boolean = context.packageManager.canRequestPackageInstalls()

    override fun openInstallSetting() {
        start(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")))
    }

    override suspend fun install(apk: Path): InstallOutcome {
        val installer = context.packageManager.packageInstaller
        val sessionId = withContext(Dispatchers.IO) { writeSession(installer, File(apk.toString())) }
        return try {
            withContext(Dispatchers.Main) { commitAndAwait(installer, sessionId) }
        } finally {
            // A session committed and done is gone already; one left open, as on a cancelled wait, is dropped.
            runCatching { installer.abandonSession(sessionId) }
        }
    }

    private fun writeSession(
        installer: PackageInstaller,
        apk: File,
    ): Int {
        val parameters =
            PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                setAppPackageName(context.packageName)
            }
        val sessionId = installer.createSession(parameters)
        try {
            installer.openSession(sessionId).use { session ->
                session.openWrite(APK_NAME, 0, apk.length()).use { output ->
                    apk.inputStream().use { input -> input.copyTo(output) }
                    session.fsync(output)
                }
            }
        } catch (exception: Exception) {
            installer.abandonSession(sessionId)
            throw exception
        }
        return sessionId
    }

    private suspend fun commitAndAwait(
        installer: PackageInstaller,
        sessionId: Int,
    ): InstallOutcome =
        suspendCancellableCoroutine { answer ->
            val action = "${context.packageName}.APP_UPDATE_INSTALLED.$sessionId"
            val receiver =
                object : BroadcastReceiver() {
                    override fun onReceive(
                        receiverContext: Context,
                        intent: Intent,
                    ) {
                        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
                        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                            IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)?.let(::start)
                            return
                        }
                        context.unregisterReceiver(this)
                        val outcome = installOutcomeOf(status, intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE))
                        if (answer.isActive) answer.resume(outcome)
                    }
                }
            ContextCompat.registerReceiver(context, receiver, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
            answer.invokeOnCancellation { runCatching { context.unregisterReceiver(receiver) } }
            // Mutable, as PackageInstaller adds the status to it; explicit, so only this app hears it.
            val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
            val result =
                PendingIntent.getBroadcast(
                    context,
                    sessionId,
                    Intent(action).setPackage(context.packageName),
                    PendingIntent.FLAG_UPDATE_CURRENT or mutable,
                )
            installer.openSession(sessionId).use { it.commit(result.intentSender) }
        }

    /** Starts [intent] from the activity on screen, or as a new task when there is none. */
    private fun start(intent: Intent) {
        val activity = shownActivity.current
        if (activity != null) {
            activity.startActivity(intent)
        } else {
            context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }

    private companion object {
        const val APK_NAME = "base.apk"
    }
}

/** How a session's final [status] reads; [message] is Android's own reason, kept for a failure. */
internal fun installOutcomeOf(
    status: Int,
    message: String?,
): InstallOutcome =
    when (status) {
        PackageInstaller.STATUS_SUCCESS -> InstallOutcome.Installed
        PackageInstaller.STATUS_FAILURE_ABORTED -> InstallOutcome.Cancelled
        else -> InstallOutcome.Failed(message?.takeIf(String::isNotBlank))
    }
