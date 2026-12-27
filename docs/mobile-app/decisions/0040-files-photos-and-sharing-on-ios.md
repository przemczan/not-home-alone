# 0040: Files, photos, the camera and sharing on iOS

The iPhone app takes files in and out through the system's own pickers, camera,
share sheet and preview. Sharing into chat from another app is left out.

- **Status:** agreed, 2026-12-25, in [Files, photos, camera and sharing on iOS](/tasks/e0535b07-66cc-4e6e-ae7c-53cfb69a1571).

## Context

[0033](0033-ios-app.md) left stand-ins for everything that takes a file in or
out of the app. The shared code already holds the rules: files are copied into
the app's cache, uploaded in resumable parts and cleared on sign-out
([0005](0005-live-updates-and-uploads.md)).

## Decision

- **Pickers:** `PHPickerViewController` for photos and videos and the Files
  app's picker for the rest. Both run outside the app, so neither needs a
  permission.
- **The camera** is `UIImagePickerController`, which asks for the camera, and
  for the microphone when a video is taken. With no camera, as in the
  Simulator, or with the permission refused, the app says so. The texts iOS
  shows as it asks are in `Info.plist`, with each language's in
  `App/InfoPlist.xcstrings`.
- **Picked files** are copied to `Caches/picked` at once, as iOS takes them back
  when the picker's answer is handled, and then moved to `Caches/chat-uploads`.
  iOS gives the app's folders a new address with each update, so a kept path is
  looked up again by its file name.
- **Photos from the library** are loaded by the upload queue, one after another,
  so the screen shows them coming, and they come also when the member leaves it.
- **A HEIC from the photo picker** becomes a JPEG, as the app can't show a HEIC
  while it is being sent. One picked in the Files app is sent as it is.
- **Saving** asks where in the Files app. **Sharing** opens the share sheet, and
  the copy stays until the next share or sign-out. **Opening** shows the file
  over the app in Quick Look, and the copy goes when that closes, or when the
  member loses sight of what it is of.
- **Profile photos** are turned, cropped and drawn anew by ImageIO and Core
  Graphics, so none of the photo's metadata is sent.
- **Copied secrets**, such as recovery codes, stay on this phone and leave the
  clipboard after 2 minutes.

## The proof

`FilesJourney` in the app's UI tests goes through the files after signing in to
a real server. On 2026-12-25, on GitHub's `macos-26` image with Xcode 26.4.1
and an iPhone 17 Simulator on iOS 26.5, these steps passed:

- the app says there is no camera, in chat and for a profile photo;
- two photos are picked and sent to chat, upright, the HEIC as a JPEG;
- a sent photo opens and the share sheet shows it;
- it is saved where the member chooses in the Files app;
- a profile photo is picked, turned, cropped and saved;
- a document's PDF opens in the system's preview, which closes back to the
  document.

On 2026-12-26 the whole journey passed in
[one run](https://github.com/przemczan/not-home-alone/actions/runs/51870627724),
and so did the script's check after it, that signing out leaves none of these
files on the phone.

No test on iOS covers copied codes leaving the clipboard, a real camera, a
refused camera permission, resuming an interrupted upload, or picking from the
Files app.

## Known limits

- **No sharing into chat from other apps.** It needs a share extension: a second
  app target with its own memory limit and no Compose screens of ours, and an
  app group to hand it the token and the files. That is more than a proof of the
  shared code needs. The member attaches the file from chat instead.
- **An upload pauses while iOS suspends the app**, soon after the member leaves
  it, and goes on from where it was when they come back. A background
  `URLSession` would go on, but outside the shared upload client.

## Alternatives rejected

- **The photo picker's `compatible` mode** instead of our own JPEG: it converts
  videos too, and the member waits for it.
- **Asking for the photo library:** the picker needs no permission.
- **Handing a PDF to another app:** iOS has no default app for a type, and Quick
  Look shows it with sharing at hand.
