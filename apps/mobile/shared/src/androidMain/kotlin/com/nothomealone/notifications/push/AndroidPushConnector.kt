package com.nothomealone.notifications.push

import android.content.Context
import android.content.pm.PackageManager
import org.unifiedpush.android.connector.INSTANCE_DEFAULT
import org.unifiedpush.android.connector.UnifiedPush
import org.unifiedpush.android.connector.data.ResolvedDistributor

/**
 * The [PushConnector] on UnifiedPush's connector library. The Play build carries the embedded FCM
 * distributor, so the app's own package is a distributor there; the connector lists it only while Google
 * Play services is installed, where FCM can work. The F-Droid build has none of its own and needs an app
 * such as ntfy.
 *
 * The app keeps one registration, the connector's default instance.
 */
class AndroidPushConnector(
    private val context: Context,
) : PushConnector {
    override fun distributors(): List<PushDistributor> =
        UnifiedPush.getDistributors(context).map { packageName ->
            PushDistributor(packageName = packageName, label = labelOf(packageName), embedded = packageName == context.packageName)
        }

    override fun useDistributor(): String? {
        val installed = UnifiedPush.getDistributors(context)
        UnifiedPush.getSavedDistributor(context)?.takeIf { it in installed }?.let { return it }
        val external = installed.filter { it != context.packageName }
        val chosen =
            external.singleOrNull()
                ?: defaultDistributor()?.takeIf { it in external }
                ?: context.packageName.takeIf { it in installed }
                // Several apps and none the member's default: the first, which Settings lets them change.
                ?: external.firstOrNull()
                ?: return null
        UnifiedPush.saveDistributor(context, chosen)
        return chosen
    }

    override fun chooseDistributor(packageName: String) {
        if (UnifiedPush.getSavedDistributor(context) == packageName) return
        UnifiedPush.unregister(context, INSTANCE_DEFAULT)
        UnifiedPush.saveDistributor(context, packageName)
    }

    override fun register(vapidPublicKey: String) = UnifiedPush.register(context, INSTANCE_DEFAULT, null, vapidPublicKey)

    override fun unregister() = UnifiedPush.unregister(context, INSTANCE_DEFAULT)

    private fun defaultDistributor(): String? = (UnifiedPush.resolveDefaultDistributor(context) as? ResolvedDistributor.Found)?.packageName

    private fun labelOf(packageName: String): String {
        val packages = context.packageManager
        return try {
            packages.getApplicationLabel(packages.getApplicationInfo(packageName, 0)).toString()
        } catch (_: PackageManager.NameNotFoundException) {
            packageName
        }
    }
}
