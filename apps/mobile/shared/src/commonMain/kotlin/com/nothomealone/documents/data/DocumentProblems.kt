package com.nothomealone.documents.data

import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.isNotFound

/** The server's refusals of a document's form (packages/contracts/src/problem.ts, docs/documents/spec.md). */
private const val DOCUMENT_CHANGED_SINCE = "/problems/document-changed-since"
private const val FILE_TYPE_NOT_SUPPORTED = "file-type-not-supported"
private const val FILE_NOT_USABLE = "file-not-usable"
private const val MODULE_PERMISSION_TOO_LOW = "/problems/module-permission-too-low"

/**
 * Whether the last load says the member may not see what was loaded before: it is hidden, deleted or its module is off
 * (404), or they may no longer open Documents at all (403). A failure of any other kind says nothing about that.
 */
fun LoadState<*>.isOutOfSight(): Boolean =
    isNotFound() ||
        when (this) {
            is LoadState.Content -> staleError.isPermissionTooLow()
            is LoadState.Error -> cause.isPermissionTooLow()
            LoadState.Loading -> false
        }

/** The same state, with nothing of its content left once it [isOutOfSight]. */
fun <T> LoadState<T>.onlyInSight(): LoadState<T> {
    val refusal = (this as? LoadState.Content)?.staleError
    return if (refusal != null && isOutOfSight()) LoadState.Error(refusal) else this
}

private fun Exception?.isPermissionTooLow(): Boolean = (this as? ApiProblemException)?.problem?.type == MODULE_PERMISSION_TOO_LOW

/** Whether someone saved or renewed the document since the version the form started from. */
fun Exception?.isChangedSince(): Boolean = (this as? ApiProblemException)?.problem?.type == DOCUMENT_CHANGED_SINCE

/** The upload the server can't read as a photo or a PDF, which its refusal names after the reason; null for any other failure. */
fun Exception?.unsupportedFileId(): String? {
    val reasons = reasons()
    val at = reasons.indexOf(FILE_TYPE_NOT_SUPPORTED)
    return if (at == -1) null else reasons.getOrNull(at + 1)
}

/** Whether some of the files sent can't be used, such as an upload the server has since let go of. */
fun Exception?.isFileNotUsable(): Boolean = FILE_NOT_USABLE in reasons()

private fun Exception?.reasons(): List<String> = (this as? ApiProblemException)?.problem?.reasons.orEmpty()
