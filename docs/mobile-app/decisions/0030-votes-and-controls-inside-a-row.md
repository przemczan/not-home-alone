# 0030: Votes, and controls inside a row

A poll's options are tiles inside a chat message. This adds two rules to the
[UI guidelines](../ui-guidelines.md): a control inside a row has its own tap,
and how a vote looks.

- **Status:** agreed, 2026-12-24, with the design of [Chat on Android: family polls](/tasks/157ad274-d5f4-4169-a2e1-0f75ae2bd353)
  ([mockup](../../chat/research/polls-android.html)).

## Context

A tap anywhere on a chat message opens its options, so voting would take two
taps. Nor did the guidelines have a control for a vote: chips can't hold a bar
and faces, and a circle at a row's start only ever means done. The web shows
your vote in orange, which in the app means the main action.

## Decision

- **A control inside a row has its own tap.** Holding it still opens the row's
  options, and a swipe on it is still the row's.
- **A vote is a set of tiles in `fill`**, each with its text, a bar and who
  chose it. Yours has a `primary` outline, bar and a check at the end.
- **Once closed, the `primary` bar is the winner's**, with the words "Most
  votes". The check still marks what you chose.
- **A tile without `fill` can only be read:** closed, offline or view only. It
  keeps its height, so nothing jumps.

## Alternatives rejected

- **Voting in a panel:** two taps for the act a poll is for.
- **Your vote in orange, as on the web:** orange has one meaning in the app.
