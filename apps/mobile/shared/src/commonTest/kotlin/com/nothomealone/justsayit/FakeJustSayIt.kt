package com.nothomealone.justsayit

import androidx.compose.runtime.Composable
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.SuggestedChoice
import com.nothomealone.modules.SuggestedLook
import com.nothomealone.modules.SuggestedThing
import com.nothomealone.modules.Suggestion
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_just_say_it_kinds_task
import com.nothomealone.resources.ic_square_check
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelTitle
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/** Answers each sentence with [answer], once it is there. */
internal class FakeJustSayItRepository : JustSayItRepository {
    var answer = CompletableDeferred<List<Suggestion>>()

    override val offer: Flow<LoadState<JustSayItOffer?>> = flowOf(LoadState.Loading)

    override fun reloadOffer() = Unit

    override suspend fun suggestionsIn(
        sentence: String,
        sentTo: SentenceReceiver,
    ): List<Suggestion> = answer.await()
}

/** A suggestion that is added unless it is [refused], and waits for a [choice] if it has one. */
internal class FakeThing(
    override val title: String,
    private val choice: SuggestedChoice? = null,
) : SuggestedThing {
    var refused = false
    var tries = 0

    override val kind: StringResource = Res.string.common_just_say_it_kinds_task
    override val icon: DrawableResource = Res.drawable.ic_square_check

    @Composable
    override fun look() = SuggestedLook(supporting = null, choice = choice)

    @Composable
    override fun panel(
        choosing: Boolean,
        onClose: () -> Unit,
    ): DockPanel {
        val panelTitle = if (choosing) "Choosing for $title" else "Changing $title"
        return DockPanel(key = panelTitle, title = panelTitle, onClose = onClose) { PanelTitle(panelTitle) }
    }

    override suspend fun add(): Boolean {
        tries++
        return !refused
    }
}
