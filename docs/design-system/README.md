# Design system

NotHomeAlone's look: the design system, a one-time copy of not-unreachable's
with a family's tone, sizes and navigation, and the logo, as SVG in dark and
light variants.

- [spec.md](spec.md): the design system's colours, tokens, themes, tone, layout, page layout, interaction states, forms, feedback, sizes, member colours, navigation, libraries, comments and logo.

## Decisions

- [0001-ember-accent.md](decisions/0001-ember-accent.md): not-unreachable's Ember accent and palette, kept as they are.
- [0002-warm-plain-tone.md](decisions/0002-warm-plain-tone.md): a warm, plain tone, softer corners, Geist kept.
- [0003-mobile-first.md](decisions/0003-mobile-first.md): phone layout first, breakpoints at 768px and 1024px, tested at 360px.
- [0004-light-and-dark-themes.md](decisions/0004-light-and-dark-themes.md): light and dark, following the system, Auto / Light / Dark per device.
- [0005-package-and-prefix.md](decisions/0005-package-and-prefix.md): a one-time copy as `@nothomealone/design-system`, prefix `nha-`, the brand check.
- [0006-touch-and-text-sizes.md](decisions/0006-touch-and-text-sizes.md): 44px touch targets, 16px body, 14px the smallest text, everywhere.
- [0007-member-colours.md](decisions/0007-member-colours.md): eight member colours, assigned on joining, changeable, where they show.
- [0008-phone-navigation.md](decisions/0008-phone-navigation.md): a bottom bar with Today, Shopping, Calendar, Chat and More.
- [0009-emoji.md](decisions/0009-emoji.md): emoji in members' writing and chat reactions, none in the app's own text.
- [0010-family-name-screens.md](decisions/0010-family-name-screens.md): the family name in the header, Settings › Family and set-up.
- [0011-fullcalendar-views.md](decisions/0011-fullcalendar-views.md): FullCalendar 7 for the calendar views, restyled to the tokens.
- [0012-tiptap-markdown-editor.md](decisions/0012-tiptap-markdown-editor.md): Tiptap 3 with its Markdown extension for notes.
- [0013-not-alone-logo.md](decisions/0013-not-alone-logo.md): the "Not alone" logo, a roof over two dots, in light and dark.
- [0014-comments-and-mentions.md](decisions/0014-comments-and-mentions.md): comments as plain text, @mentions stored as `<@memberId>` tokens, neutral segments in the design system.
- [0015-redesign-direction.md](decisions/0015-redesign-direction.md): the redesign on shadcn/ui and Radix, tokens renamed to shadcn/ui's names, a solid focus ring, one radius scale, one page layout, one form pattern and Sonner feedback.
- [0016-one-page-width.md](decisions/0016-one-page-width.md): every web page wide, the narrow column only for a short message page.
- [0017-chat-messages-in-one-column.md](decisions/0017-chat-messages-in-one-column.md): every chat message in one column, the viewer's own included.
- [0018-two-tone-logo.md](decisions/0018-two-tone-logo.md): the web app's logo with the lowercase two-tone name; the mobile app keeps the earlier one.
- [0019-tabs-that-do-not-fit.md](decisions/0019-tabs-that-do-not-fit.md): tab bars never scroll; the tabs that don't fit go in a More menu at the end.

## Logo

- [logo/](logo/): the icon and the full logo as SVG, each in light and dark, and the earlier set the mobile app keeps; which to use where is in the [spec](spec.md#logo).

## Research

- [research/not-unreachable-design-system.md](research/not-unreachable-design-system.md): not-unreachable's tokens, themes, components, layouts, icons, accessibility, lint rules, packaging and branding seam, each marked carry over, adapt or drop for a family hub.
- [research/family-hub-gaps.md](research/family-hub-gaps.md): the components and patterns a family hub needs that the design system lacks, per module.
- [research/brand-preview.html](research/brand-preview.html): four palettes in light and dark on phone screens, member colours, phone navigation, family name screens, sizes and tone, with WCAG ratios.
- [research/calendar-and-editor-libraries.md](research/calendar-and-editor-libraries.md): calendar-view and Markdown-editor libraries compared with building them.
- [research/logo-options.html](research/logo-options.html): the five logo options in light and dark, at favicon, icon and header sizes.
- [research/redesign-direction.html](research/redesign-direction.html): the redesign direction in light and dark, at 360px and desktop widths: tokens, every interaction state, motion, the Settings page layout, the event form in a dialog and a phone sheet, and feedback.
- [research/remaining-screens.html](research/remaining-screens.html): the signed-out screens, Today, Notifications, the Account page and its five tabs, the 404 and not-available screens, their states, and the consistency rules the final pass and its checks enforce.
- [research/tabs-overflow.html](research/tabs-overflow.html): the More tab, live in Settings, Notes and Tasks at 360px, 768px and 1280px, in light and dark, beside the alternatives.

## Links

- [Docs index](../README.md)
- [architecture](../architecture/README.md): where the design system package sits.
- [mobile-app › design](../mobile-app/design/new-design.html): the Android app's design, which carries these tokens, type and icons over to native patterns ([mobile-app spec › Design](../mobile-app/spec.md#design)).
- Reference: not-unreachable's `docs/design/design-system.md` and `packages/design-system`.
