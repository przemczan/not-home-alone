# familyhub.pl: shopping list

familyhub.pl's "Shopping Lists" ("Listy zakupów"): a family holds many named
lists of items, each item ticked off when bought, updated live for everyone.
Facts only, as seen on 2026-12-12; how they were gathered is in the [overview](familyhub-overview.md#how-this-was-gathered).

## Screens

- **Shopping lists** (`/shopping`): "Shared grocery lists for {family}".
  One page: the family's lists on one side ("My Lists", with a count), the
  chosen list's items on the other ([code], [texts]).
  - List panel: "Pinned" lists first, then "Other"; sort by date or name;
    "New List"; "Archived Lists" ([code]).
  - Item panel: a quick-add field ("Add an item, e.g. milk, bread, eggs"),
    "Add Item" for the full form, "{remaining} of {total} items remaining",
    items grouped by category, "Show/Hide purchased", "Clear purchased",
    "Archive list", "Delete list", "Send to chat" ([code]).
  - Empty states: "No lists yet", "No items yet", "Everything purchased"
    ([code]).
- **Create list** dialog: "List Name" ("e.g., Weekly Groceries") ([code]).
- **Add item** dialog: "Item Name" ("What do you need?"), "Quantity", "Unit",
  "Category", "Notes" ("Any specific brand or details?") ([code]).
- **Dashboard:** "To buy" count of unticked items in "Today at a glance", and
  a shopping quick action ([dashboard-code], [texts]).

## Main flows

1. **Create a list:** "New List" › name › "Create List". The new list is
   chosen at once ([code]).
2. **Quick add:** type one or more items in the quick-add field, split by
   comma, semicolon or new line › Enter. Each becomes an item with quantity 1
   and category "Other"; duplicates are dropped, at most 50 at a time, longer
   names cut to 200 characters ([code]).
3. **Add an item in full:** "Add Item" › name, quantity, unit, category,
   notes › "Add" ([code]).
4. **Tick off:** tap an item's checkbox; it is marked bought with who and when.
   Tapping again unticks it ([code]).
5. **Clear purchased:** "Clear purchased" › confirm "Delete {count} purchased
   items from this list? This cannot be undone." ([code]).
6. **Archive / restore a list:** "Archive list" hides it from the lists;
   "Archived Lists" shows it again with "Restore list" and "Delete
   permanently" ([code]).
7. **Pin a list:** "Pin" / "Unpin" moves it to "Pinned" ([code]).
8. **Delete a list:** confirm "delete this list and all its items?" ([code]).
9. **Send to chat:** opens chat with a ready message: "🛒 {list name}", its
   unticked items (up to 30, with quantity and unit) and a link back to the
   list; the member can edit it before sending ([code], [texts]).
10. **Offline:** lists and items added offline are kept and sent later
    ("saved offline - will sync when online") ([code]).

## Data fields

- **List:** name, description (not editable on the screen), family, created
  by, created at, active/archived ([code]).
- **Item:** name, quantity (default 1), unit (optional), category, notes
  (optional), added by, bought (yes/no), bought by, bought at ([code]).
- **Units:** pieces "szt", "opak", "paczka", "worek", "puszka", "butelka",
  "słoik"; weights g, kg, dag; or none ([texts]).
- **Categories:** Produce, Dairy, Meat & Seafood, Bakery, Frozen, Pantry,
  Beverages, Snacks, Household, Personal Care, Other ([code]).
- **Pins** are kept per device, not shared with the family ([code]).

## Sharing and who sees what

- Every list belongs to the family; every member with access sees all of its
  lists. No private list was seen ([code]).
- Per-member rights: "Can view shopping", "Can add items", "Can check items",
  "Can delete items"; without the first the screen says "You don't have
  permission to view shopping lists" ([texts], [code]).
- Changes to items show up live on every open screen ([code]).

## Notifications

- Settings have a "Shopping" notification switch, global and per family
  ([texts]).
- **Not seen:** which shopping changes send a notification; the app's
  notification texts have none for shopping ([texts]).

## Mobile vs web

- One screen for both, laid out for the screen size; no phone-only or
  computer-only action in the screen code ([code]).

## Limits

- In the current free mode: unlimited lists and items. In the paid mode
  (off now) the free plan had 3 lists of 5 items and no archive ([config]).

## Not seen

- Item suggestions from history or a product catalogue.
- Editing an item after adding it, and reordering items by hand.
- Who added an item shown on the item (the field is stored).
- A per-shop or per-occasion list type beyond the list's name.

## Sources

[code]: https://familyhub.pl/assets/Shopping-BJCt7PYC.js
[dashboard-code]: https://familyhub.pl/assets/Dashboard-fv1JBtTN.js
[texts]: https://familyhub.pl/assets/index-CV00lGSe.js
[config]: https://familyhub.pl/assets/index-CV00lGSe.js

- [Shopping screen code][code], `/shopping`, fetched 2026-12-12.
- [Dashboard screen code][dashboard-code].
- [App code and texts][texts]: texts, units, plan limits and app settings.
