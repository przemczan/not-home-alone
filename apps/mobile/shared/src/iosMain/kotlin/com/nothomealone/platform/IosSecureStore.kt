package com.nothomealone.platform

import kotlinx.cinterop.BetaInteropApi
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.alloc
import kotlinx.cinterop.memScoped
import kotlinx.cinterop.ptr
import kotlinx.cinterop.value
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import platform.CoreFoundation.CFDictionaryCreateMutable
import platform.CoreFoundation.CFDictionarySetValue
import platform.CoreFoundation.CFMutableDictionaryRef
import platform.CoreFoundation.CFRelease
import platform.CoreFoundation.CFStringRef
import platform.CoreFoundation.CFTypeRefVar
import platform.CoreFoundation.kCFBooleanTrue
import platform.CoreFoundation.kCFTypeDictionaryKeyCallBacks
import platform.CoreFoundation.kCFTypeDictionaryValueCallBacks
import platform.Foundation.CFBridgingRelease
import platform.Foundation.CFBridgingRetain
import platform.Foundation.NSData
import platform.Foundation.NSString
import platform.Foundation.NSUTF8StringEncoding
import platform.Foundation.create
import platform.Foundation.dataUsingEncoding
import platform.Security.SecItemAdd
import platform.Security.SecItemCopyMatching
import platform.Security.SecItemDelete
import platform.Security.errSecDecode
import platform.Security.errSecItemNotFound
import platform.Security.errSecSuccess
import platform.Security.kSecAttrAccessible
import platform.Security.kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
import platform.Security.kSecAttrAccount
import platform.Security.kSecAttrService
import platform.Security.kSecClass
import platform.Security.kSecClassGenericPassword
import platform.Security.kSecReturnData
import platform.Security.kSecValueData
import platform.darwin.OSStatus

/**
 * The [SecureStore] on iOS: each secret is a password in the Keychain, readable once the phone was unlocked
 * after a restart, and never in a backup or on another device (docs/mobile-app/decisions/0006).
 *
 * The Keychain outlives the app, unlike everything else the app keeps: after a new install, AuthRepository.restore
 * clears a token kept with no server.
 */
@OptIn(ExperimentalForeignApi::class, BetaInteropApi::class)
internal class IosSecureStore : SecureStore {
    override suspend fun get(name: String): String? =
        inKeychain {
            memScoped {
                val found = alloc<CFTypeRefVar>()
                val status =
                    query(name) { query ->
                        CFDictionarySetValue(query, kSecReturnData, kCFBooleanTrue)
                        SecItemCopyMatching(query, found.ptr)
                    }
                // An item that can't be read any more is as if nothing were kept, as on Android.
                if (status == errSecItemNotFound || status == errSecDecode) return@memScoped null
                check(status, "read")
                (CFBridgingRelease(found.value) as? NSData)?.let { NSString.create(it, NSUTF8StringEncoding) as String? }
            }
        }

    override suspend fun put(
        name: String,
        value: String,
    ) = inKeychain {
        delete(name)
        @Suppress("CAST_NEVER_SUCCEEDS")
        val data = CFBridgingRetain((value as NSString).dataUsingEncoding(NSUTF8StringEncoding))
        try {
            val status =
                query(name) { item ->
                    CFDictionarySetValue(item, kSecAttrAccessible, kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly)
                    CFDictionarySetValue(item, kSecValueData, data)
                    SecItemAdd(item, null)
                }
            check(status, "keep")
        } finally {
            CFRelease(data)
        }
    }

    override suspend fun remove(name: String) = inKeychain { delete(name) }

    // The Keychain can block, as while the phone unlocks it.
    private suspend fun <T> inKeychain(block: () -> T): T = withContext(Dispatchers.Default) { block() }

    private fun delete(name: String) {
        val status = query(name) { SecItemDelete(it) }
        if (status != errSecItemNotFound) check(status, "remove")
    }

    /** Calls [use] with a query for the secret called [name]. */
    private fun query(
        name: String,
        use: (CFMutableDictionaryRef?) -> OSStatus,
    ): OSStatus {
        val query = CFDictionaryCreateMutable(null, 0, kCFTypeDictionaryKeyCallBacks.ptr, kCFTypeDictionaryValueCallBacks.ptr)
        try {
            CFDictionarySetValue(query, kSecClass, kSecClassGenericPassword)
            query.setString(kSecAttrService, SERVICE)
            query.setString(kSecAttrAccount, name)
            return use(query)
        } finally {
            CFRelease(query)
        }
    }

    private fun CFMutableDictionaryRef?.setString(
        key: CFStringRef?,
        value: String,
    ) {
        // The dictionary retains it too.
        val retained = CFBridgingRetain(value)
        CFDictionarySetValue(this, key, retained)
        CFRelease(retained)
    }

    private fun check(
        status: OSStatus,
        what: String,
    ) = check(status == errSecSuccess) { "The Keychain couldn't $what a secret: $status" }

    private companion object {
        const val SERVICE = "secure_store"
    }
}
