package com.nothomealone.settings.updates

/** The branch a test instance goes back to once its own is merged. */
internal const val MAIN_BRANCH = "main"

private const val SHORT_COMMIT_LENGTH = 7

internal fun shortCommit(commit: String): String = commit.take(SHORT_COMMIT_LENGTH)

/** [commit] on GitHub, in [repository], `owner/name`. */
internal fun commitUrl(
    repository: String,
    commit: String,
): String = "https://github.com/$repository/commit/$commit"

/**
 * `owner/name` of a git repository on GitHub, as config.env may name it: `https://github.com/o/r`,
 * `git@github.com:o/r` or `ssh://git@github.com/o/r`, each with or without `.git`; null for any other.
 */
internal fun githubRepository(url: String): String? =
    GITHUB_REPOSITORY.matchEntire(url.trim())?.let { "${it.groupValues[1]}/${it.groupValues[2]}" }

private val GITHUB_REPOSITORY =
    Regex("""^(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?$""")

/** The docs on setting a test instance up in git mode, in [repository], `owner/name`, the one releases come from. */
internal fun gitSetupUrl(repository: String): String = "https://github.com/$repository/blob/main/docs/installation/git-mode.md"
