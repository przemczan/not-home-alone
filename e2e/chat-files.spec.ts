import { readFile } from "node:fs/promises";
import { expect, test } from "./support/test.ts";
import type { Locator, Page } from "@playwright/test";
import {
  GENERAL,
  makePrivateRoom,
  messageAction,
  messageItem,
  openChat,
  openConversation,
} from "./support/chat.ts";
import { signedInFamily } from "./support/family.ts";
import { goTo } from "./support/navigation.ts";
import { memberIdOf } from "./support/notifications.ts";
import { displayNameOf, unique } from "./support/shopping-list.ts";

interface PickedFile {
  readonly name: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}

/** A one-page PDF with no content, enough to be a PDF. */
function pdfFile(name: string): PickedFile {
  const text = [
    "%PDF-1.4",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >> endobj",
    "trailer << /Root 1 0 R >>",
    "%%EOF",
    "",
  ].join("\n");
  return { name, mimeType: "application/pdf", buffer: Buffer.from(text) };
}

/** A tenth of a second of 8-bit mono PCM silence at 8 kHz, as a WAV file. */
function wavFile(name: string): PickedFile {
  const sampleRate = 8000;
  const samples = sampleRate / 10;
  const buffer = Buffer.alloc(44 + samples, 128);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + samples, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate, 28); // bytes a second
  buffer.writeUInt16LE(1, 32); // bytes a frame
  buffer.writeUInt16LE(8, 34); // bits a sample
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(samples, 40);
  return { name, mimeType: "audio/wav", buffer };
}

/** A web page whose script would run if the browser opened it rather than downloaded it. */
function htmlFile(name: string): PickedFile {
  const text = "<!doctype html><title>x</title><script>document.title = 'ran'</script>\n";
  return { name, mimeType: "text/html", buffer: Buffer.from(text) };
}

/** A phone's photo, turned by its EXIF and carrying its location (test-fixtures/media/README.md). */
async function photoFile(name: string): Promise<PickedFile> {
  const fixture = new URL(
    "../apps/server/test-fixtures/media/photo-orientation6-gps-icc.jpg",
    import.meta.url,
  );
  return { name, mimeType: "image/jpeg", buffer: await readFile(fixture) };
}

/** Picks files through the composer's paperclip, as a member would. */
async function attachFiles(page: Page, files: readonly PickedFile[]): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Załącz pliki" }).click();
  await (await chooser).setFiles([...files]);
}

/** Clicks a link that downloads, and answers the name the browser saves it under. */
async function downloadName(page: Page, link: Locator): Promise<string> {
  const download = page.waitForEvent("download");
  await link.click();
  return (await download).suggestedFilename();
}

/** A number of bytes as Settings › Files writes it under 1 MB, in Polish. */
function bytesToRead(bytes: number): string {
  const format = new Intl.NumberFormat("pl", { maximumFractionDigits: 1 });
  return bytes >= 1024 ? `${format.format(bytes / 1024)} KB` : `${format.format(bytes)} B`;
}

/** Opens Settings › Files as the admin. */
async function openFileSettings(admin: Page): Promise<void> {
  await admin.goto("/");
  await goTo(admin, "Ustawienia");
  await admin
    .getByRole("navigation", { name: "Sekcje ustawień" })
    .getByRole("link", { name: "Pliki" })
    .click();
  await expect(admin.getByRole("heading", { name: "Limity przesyłania" })).toBeVisible();
}

test("files sent with no text show live, play or download by their name, count in storage use, and go with their message", async ({
  browser,
}) => {
  const [anna, ben, admin] = await signedInFamily(browser, [
    { role: "parent" },
    { role: "child" },
    { role: "parent", isAdmin: true },
  ]);
  const annaName = await displayNameOf(anna);
  const room = unique("Dokumenty");
  const pdf = pdfFile(`${unique("plan")}.pdf`);
  const wav = wavFile(`${unique("nagranie")}.wav`);
  const html = htmlFile(`${unique("strona")}.html`);
  await makePrivateRoom(anna, room, [await memberIdOf(ben)]);

  await openChat(anna);
  await openConversation(anna, room);
  await openChat(ben);
  await openConversation(ben, room);

  await test.step("A attaches a PDF, a WAV and a web page, and sends them with no text", async () => {
    await attachFiles(anna, [pdf, wav, html]);
    const send = anna.getByRole("button", { name: "Wyślij" });
    await expect(send).toBeEnabled();
    await send.click();
    await expect(messageItem(anna, pdf.name)).toBeVisible();
    await expect(messageItem(anna, pdf.name)).toContainText(html.name);
  });

  const message = messageItem(ben, pdf.name);
  const pdfLink = message.getByRole("link", { name: pdf.name, exact: true });
  const htmlLink = message.getByRole("link", { name: html.name, exact: true });
  let pdfUrl = "";

  await test.step("B sees them live, and the audio plays in the page", async () => {
    await expect(pdfLink).toBeVisible();
    await expect(htmlLink).toBeVisible();
    const audio = message.getByLabel(wav.name, { exact: true });
    await expect(audio).toHaveJSProperty("tagName", "AUDIO");
    const played = await audio.evaluate(async (player) => {
      if (!(player instanceof HTMLAudioElement)) return false;
      player.muted = true;
      await player.play();
      player.pause();
      return player.error === null;
    });
    expect(played, "the audio plays").toBe(true);
    await expect(message.getByText("Tego pliku nie da się tu odtworzyć")).toHaveCount(0);
  });

  await test.step("B downloads the web page and the PDF by their names, and neither opens in the browser", async () => {
    const roomUrl = ben.url();
    expect(await downloadName(ben, htmlLink)).toBe(html.name);
    expect(await downloadName(ben, pdfLink)).toBe(pdf.name);
    await expect(ben).toHaveURL(roomUrl);
    expect(ben.context().pages()).toHaveLength(1);

    for (const link of [htmlLink, pdfLink]) {
      const url = await link.getAttribute("href");
      expect(url).not.toBeNull();
      const response = await ben.request.get(url ?? "");
      expect(response.status()).toBe(200);
      expect(response.headers()["content-disposition"]).toMatch(/^attachment/);
    }
    pdfUrl = (await pdfLink.getAttribute("href")) ?? "";
  });

  await test.step("an admin sees A's three files and their bytes under Settings › Files › Storage use", async () => {
    await openFileSettings(admin);
    const chat = admin.getByRole("region", { name: "Czat" });
    const row = chat.getByRole("row").filter({ hasText: annaName });
    const cells = row.getByRole("cell");
    await expect(cells).toHaveText([
      new RegExp(annaName),
      "3",
      bytesToRead(pdf.buffer.length + wav.buffer.length + html.buffer.length),
    ]);
  });

  await test.step("A deletes the message: Message deleted shows on both screens, and its files are gone", async () => {
    await messageAction(anna, pdf.name, "Usuń");
    const dialog = anna.getByRole("dialog", { name: "Usunąć tę wiadomość?" });
    await dialog.getByRole("button", { name: "Usuń", exact: true }).click();
    await expect(dialog).toBeHidden();

    for (const page of [anna, ben]) {
      await expect(messageItem(page, pdf.name)).toHaveCount(0);
      await expect(messageItem(page, "Wiadomość usunięta")).toHaveCount(1);
    }
    const response = await ben.request.get(pdfUrl);
    expect(response.status(), "the deleted message's file").toBe(404);
  });
});

test("a photo shows its thumbnail, opens large, and downloads its original without its metadata", async ({
  browser,
}) => {
  const [anna, ben] = await signedInFamily(browser, [{ role: "parent" }, { role: "child" }]);
  const room = unique("Zdjęcia");
  const photo = await photoFile(`${unique("wakacje")}.jpg`);
  await makePrivateRoom(anna, room, [await memberIdOf(ben)]);
  await openChat(anna);
  await openConversation(anna, room);
  await openChat(ben);
  await openConversation(ben, room);

  await test.step("A sends a photo with no text", async () => {
    await attachFiles(anna, [photo]);
    const send = anna.getByRole("button", { name: "Wyślij" });
    await expect(send).toBeEnabled();
    await send.click();
  });

  const open = ben.getByRole("button", { name: `Otwórz ${photo.name}`, exact: true });

  await test.step("B sees its thumbnail live, in the message", async () => {
    const thumbnail = open.locator(`img[alt="${photo.name}"]`);
    await expect(thumbnail).toBeVisible();
    await expect
      .poll(async () =>
        thumbnail.evaluate((image) => (image instanceof HTMLImageElement ? image.naturalWidth : 0)),
      )
      .toBeGreaterThan(0);
  });

  await test.step("B opens it large and downloads the original, a JPEG without its EXIF", async () => {
    await open.click();
    const viewer = ben.getByRole("dialog", { name: photo.name });
    await expect(viewer.locator(`img[alt="${photo.name}"]`)).toBeVisible();
    const waiting = ben.waitForEvent("download");
    await viewer.getByRole("link", { name: "Pobierz oryginał" }).click();
    const download = await waiting;
    expect(download.suggestedFilename()).toBe(photo.name);
    const original = await readFile(await download.path());
    expect([...original.subarray(0, 3)], "a JPEG's start of image").toEqual([0xff, 0xd8, 0xff]);
    expect(original.includes("Exif"), "the location and camera are gone").toBe(false);
  });
});

// The size limit is the whole instance's, so it is lowered once, on desktop, and given back.
test("a file over the size limit an admin lowered shows the limit in the composer", async ({
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Changes the instance's size limit once");
  const [anna, admin] = await signedInFamily(browser, [
    { role: "parent" },
    { role: "parent", isAdmin: true },
  ]);
  const sizeLimit = admin.getByLabel("Największy plik");
  const save = admin
    .getByRole("region", { name: "Limity przesyłania" })
    .getByRole("button", { name: "Zapisz zmiany" });
  const saved = admin.getByText("Zapisano limity przesyłania.");

  await openFileSettings(admin);
  await expect(sizeLimit).toHaveValue(/^\d+$/);
  const limitBefore = await sizeLimit.inputValue();
  await sizeLimit.fill("1");
  await save.click();
  await expect(saved).toBeVisible();
  // Dismissed, so the toast of the save that gives the limit back stands alone.
  await admin.getByRole("button", { name: "Dismiss" }).click();
  await expect(saved).toBeHidden();
  try {
    await openChat(anna);
    await openConversation(anna, GENERAL);
    const name = `${unique("film")}.bin`;
    await attachFiles(anna, [
      { name, mimeType: "application/octet-stream", buffer: Buffer.alloc(1536 * 1024, 1) },
    ]);
    await expect(anna.getByText(`${name} jest większy niż 1 MB`)).toBeVisible();
    await expect(anna.getByRole("button", { name: "Wyślij" })).toBeDisabled();
  } finally {
    await sizeLimit.fill(limitBefore);
    await save.click();
    await expect(saved).toBeVisible();
  }
});
