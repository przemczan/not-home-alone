package com.nothomealone.profile

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_language_family_default
import com.nothomealone.resources.accounts_profile_language_label
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.RadioGroup
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/** The profile's languages: the family's default, then each of the app's; choosing one saves it and closes. */
@Composable
internal fun LanguageSheet(
    state: BottomSheetState,
    language: String?,
    onLanguageChosen: (String?) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val title = stringResource(Res.string.accounts_profile_language_label)
    val familyDefault = stringResource(Res.string.accounts_profile_language_family_default)
    val names = PROFILE_LANGUAGES.associateWith { languageName(it) }
    BottomSheet(state = state, onDismiss = {}, title = title) {
        RadioGroup(
            value = language,
            onValueChange = { chosen ->
                if (chosen != language) onLanguageChosen(chosen)
                scope.launch { state.hide() }
            },
            options = listOf(null) + PROFILE_LANGUAGES,
            optionLabel = { it?.let(names::getValue) ?: familyDefault },
            contentDescription = title,
            modifier = Modifier.padding(horizontal = NhaSpacing.space5),
        )
    }
}

/** The languages a profile can be in, as the web offers them. */
private val PROFILE_LANGUAGES: List<String> = listOf("en", "pl")
