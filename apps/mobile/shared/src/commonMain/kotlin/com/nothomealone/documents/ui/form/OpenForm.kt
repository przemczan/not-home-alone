package com.nothomealone.documents.ui.form

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** The form open over a screen; [tray] holds its picked files and names its view model. */
@Serializable
sealed interface OpenForm {
    val tray: String

    @Serializable
    data class New(
        /** Typed in the dock already. */
        val title: String = "",
        override val tray: String = newDocumentFormTray(),
    ) : OpenForm

    @Serializable
    data class Edit(
        override val tray: String = newDocumentFormTray(),
    ) : OpenForm

    @Serializable
    data class Renew(
        override val tray: String = newDocumentFormTray(),
    ) : OpenForm
}

/** Which form a screen has open, if any. */
@Stable
class OpenFormState(
    open: OpenForm? = null,
) {
    var open: OpenForm? by mutableStateOf(open)

    fun close() {
        open = null
    }
}

/** Saved, so the form is open again after Android ended the app behind the camera. */
@Composable
fun rememberOpenFormState(): OpenFormState = rememberSaveable(saver = openFormSaver) { OpenFormState() }

private val openFormSaver: Saver<OpenFormState, String> =
    Saver(
        save = { state -> state.open?.let { Json.encodeToString(it) }.orEmpty() },
        restore = { saved -> OpenFormState(saved.ifEmpty { null }?.let { Json.decodeFromString<OpenForm>(it) }) },
    )
