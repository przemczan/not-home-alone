package com.nothomealone.documents.ui

import androidx.compose.runtime.Composable
import com.nothomealone.documents.data.DocumentPerson
import com.nothomealone.location.phone.joinNames
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_sees_unknown_member
import com.nothomealone.resources.documents_sees_you
import com.nothomealone.resources.location_phone_names_and
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.theme.memberColor
import org.jetbrains.compose.resources.stringResource

/** The person's name, also for the signed-in member. */
internal val DocumentPerson.name: String
    @Composable get() = member?.displayName ?: stringResource(Res.string.documents_sees_unknown_member)

internal val DocumentPerson.nameOrYou: String
    @Composable get() = if (isYou) stringResource(Res.string.documents_sees_you) else name

/** [words] as the language lists them: "You, Tomek and Ewa". */
@Composable
internal fun listed(words: List<String>): String =
    joinNames(words) { rest, last -> stringResource(Res.string.location_phone_names_and, rest, last) }

@Composable
internal fun PersonAvatar(person: DocumentPerson) =
    Avatar(name = person.name, color = memberColor(person.member?.colour), photoUrl = person.member?.avatarUrl)
