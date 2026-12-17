package com.nothomealone.shell

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner

/**
 * Gives [content] a ViewModelStore of its own, cleared once it leaves the composition. A sheet's view models then
 * live as long as the sheet rather than as the screen under it, so a sheet opened again starts afresh instead of
 * with what the last one left, such as a form's draft after it was saved or discarded.
 */
@Composable
fun OwnViewModelStore(content: @Composable () -> Unit) {
    val owner = remember { ScopedViewModelStoreOwner() }
    DisposableEffect(owner) { onDispose { owner.viewModelStore.clear() } }
    CompositionLocalProvider(LocalViewModelStoreOwner provides owner, content = content)
}

private class ScopedViewModelStoreOwner : ViewModelStoreOwner {
    override val viewModelStore: ViewModelStore = ViewModelStore()
}
