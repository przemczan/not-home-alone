# 0015: Bottom sheets for choices, dialogs only for blocking questions

Actions, pickers, details and forms open in a bottom sheet. A centred dialog
is kept for a question that blocks and has few outcomes. Undo after an action
is a snackbar.

- **Status:** agreed, 2026-12-15, in [Design the native mobile app](/tasks/373c3cd2-48f6-4887-968c-1208d593e9c8), with the design approved at its Review Design gate. That design page was retired and is in git history; [new-design.html](../design/new-design.html) draws the screens now. The centred dialog, the header's Save and close buttons and the top bar's menu are superseded by [0027](0027-one-dock-on-every-screen.md).

## Context

The web opens menus, popovers and dialogs from where the pointer is, often at
the top of the page. On a phone the top is out of a thumb's reach. Compose
Unstyled gives a `Drawer` with snap points, which stands in for a bottom
sheet, a `Dialog` and a `DropdownMenu`
([compose-unstyled.md](../research/compose-unstyled.md#components)). There is
no toast primitive, so the snackbar is our own on Foundation.

## Decision

| Need                                                                                                                             | Pattern                                   | Built on                      |
| -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------- |
| A list item's actions (long-press or overflow)                                                                                   | Bottom sheet of rows                      | `Drawer`                      |
| One choice from a few (theme, language, category)                                                                                | Bottom sheet with radio rows or chips     | `Drawer` + `RadioGroup`       |
| Pickers (time, date, repeat, members)                                                                                            | Bottom sheet                              | `Drawer`                      |
| Details of an item (task, event, shopping item)                                                                                  | Bottom sheet, half then full height       | `Drawer` with two snap points |
| A long form (new task, new event)                                                                                                | Full-height sheet with Save in the header | `Drawer`, expanded            |
| A blocking question with few outcomes: a destructive confirm, discard changes, "this event or all", sign out with unsent changes | Centred dialog                            | `Dialog`                      |
| A blocking question whose choices each need a line of explanation (a note's save conflict)                                       | Bottom sheet that can't be swiped away    | `Drawer`, not dismissable     |
| An app-wide stop (update the app or the server)                                                                                  | Full screen, no way past                  | a screen                      |
| Confirming a reversible action, with Undo                                                                                        | Snackbar above the bottom bar             | Foundation                    |
| A top bar's overflow                                                                                                             | Anchored menu                             | `DropdownMenu`                |

- A sheet has a grab handle and a title row with a close button. It closes
  with back, a swipe down or a tap on the scrim. A sheet with unsaved edits
  asks "Discard changes?" in a dialog first.
- A dialog has a title, one line of consequence and at most three buttons.
  The destructive one is the danger button and names the act ("Delete",
  "Sign out"). Back is the same as the cancel button.
- A snackbar shows for 6 s, or until the next one replaces it. Its action is
  one word ("Undo", "Retry"). It never carries an error that needs reading.
  Those go in an alert on the screen.
- The keyboard pushes a sheet up. A full-height sheet's fields scroll above
  the keyboard.

## Reasons

- Sheets rise from where the thumb is and keep the screen behind as context.
- Dialogs interrupt, so keeping them for real decisions keeps them noticed.
- Undo is faster and kinder than "Are you sure?" for anything reversible.
- Every row maps to a Compose Unstyled primitive, so the behaviour, focus
  and TalkBack semantics are not ours to write.

## Alternatives rejected

- **The web's dropdown menus and popovers, as they are:** out of reach at the
  top, and small on a phone.
- **Dialogs for every confirm:** too many interruptions, and they train people
  to tap through.
- **Full screens for every form:** they lose the context behind and need a
  separate back stack entry for a short edit.
