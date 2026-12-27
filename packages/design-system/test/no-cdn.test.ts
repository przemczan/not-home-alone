// @vitest-environment node
/**
 * Nothing the design system ships, nor the built web app, loads from a CDN or any other origin:
 * fonts, icons and styles are bundled. An `http(s)://` URL may appear only as an identifier the
 * browser never fetches (an XML namespace, a licence or error-message link), each allowed below
 * with its reason.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const packageSource = fileURLToPath(new URL("../src", import.meta.url));
const webDist = fileURLToPath(new URL("../../../apps/web/dist", import.meta.url));

/** The package's text files; fonts and PNG icons are binary and hold no URL. */
const PACKAGE_TEXT = /\.(?:ts|tsx|css|svg|md|txt)$/;

const CDN_HOSTS = [
  /unpkg\.com/i,
  /cdn\.jsdelivr\.net/i,
  /cdnjs\.cloudflare\.com/i,
  /\besm\.sh\b/i,
  /skypack/i,
  /fonts\.googleapis\.com/i,
  /fonts\.gstatic\.com/i,
  /use\.typekit\.net/i,
  /kit\.fontawesome\.com/i,
];

interface AllowedUrl {
  /** The URL: a string matched as a prefix, or a pattern matched against the whole URL. */
  readonly url: string | RegExp;
  /** The files it may appear in, by their path from the scanned folder. */
  readonly files: RegExp;
  readonly reason: string;
}

/** The web build's lazy MapLibre chunks: the map and its worker. */
const MAPLIBRE_SCRIPT = /^assets\/maplibre-[\w-]+\.js$/;

const ALLOWED_URLS: readonly AllowedUrl[] = [
  {
    url: "http://www.w3.org/2000/svg",
    files: /\.js$/,
    reason: "React DOM's SVG namespace (xmlns), an identifier never fetched.",
  },
  {
    url: "http://www.w3.org/2000/svg",
    files: /\.svg$/,
    reason:
      "An SVG file's own namespace (xmlns), an identifier never fetched: the brand SVGs, and the copies the web build emits to assets/.",
  },
  {
    url: "http://www.w3.org/1999/xlink",
    files: /\.js$/,
    reason: "React DOM's XLink namespace, an identifier never fetched.",
  },
  {
    url: "http://www.w3.org/XML/1998/namespace",
    files: /\.js$/,
    reason: "React DOM's XML namespace, an identifier never fetched.",
  },
  {
    url: "http://www.w3.org/1998/Math/MathML",
    files: /\.js$/,
    reason: "React DOM's MathML namespace, an identifier never fetched.",
  },
  {
    url: "https://react.dev/errors/",
    files: /\.js$/,
    reason: "The link in React's minified error messages: text, never fetched.",
  },
  {
    url: "https://motion.dev/troubleshooting/",
    files: /\.js$/,
    reason: "The link in Motion's warning and error messages: text, never fetched.",
  },
  {
    url: "https://react.i18next.com/latest/usetranslation-hook",
    files: /\.js$/,
    reason:
      "The link in a react-i18next console warning about a missing Suspense boundary: text, never fetched.",
  },
  {
    url: "https://simplewebauthn.dev/docs/packages/browser",
    files: /\.js$/,
    reason:
      "The link in a @simplewebauthn/browser console warning about an outdated call shape: text, never fetched.",
  },
  {
    url: "http://localhost",
    files: /\.js$/,
    reason:
      "TanStack Router's fallback origin when the window has none, for parsing URLs with new URL(): never fetched.",
  },
  {
    url: "http://[${e}]",
    files: /\.js$/,
    reason: "Zod's IPv6 check parses the address with new URL(): never fetched.",
  },
  {
    url: "https://json-schema.org/",
    files: /\.js$/,
    reason: "Zod's JSON Schema $schema identifiers: never fetched.",
  },
  {
    url: "http://json-schema.org/",
    files: /\.js$/,
    reason: "Zod's JSON Schema $schema identifiers: never fetched.",
  },
  {
    url: "https://app.invalid",
    files: /\.js$/,
    reason:
      "The shell's safe-path check's placeholder base for new URL() (a reserved .invalid name): never fetched.",
  },
  {
    url: "https://${",
    files: /^components\/MarkdownEditor\/extensions\.ts$/,
    reason:
      "MarkdownEditor adds https:// to a bare domain a member types as a link address: a link, never fetched.",
  },
  {
    url: "https://${",
    files: /\.js$/,
    reason:
      "MarkdownEditor's bare-domain link address in the bundle, a template literal: a link, never fetched.",
  },
  {
    url: "https://prosemirror.net/docs/guide/",
    files: /\.js$/,
    reason:
      "The link in a ProseMirror schema error message, which Tiptap bundles: text, never fetched.",
  },
  {
    url: "https://github.com/markedjs/marked",
    files: /\.js$/,
    reason:
      "The link in marked's error message, which Tiptap's Markdown support bundles: text, never fetched.",
  },
  {
    url: /^http:\/\/192\.168\.1\.20:11434\/v1$/,
    files: /\.js$/,
    reason:
      "The example of an AI provider's address, in the contracts' description and the web form's placeholder: text, never fetched.",
  },
  {
    url: /^https:\/\/developers\.openai\.com\/api\/docs\/guides\/your-data$/,
    files: /\.js$/,
    reason:
      "OpenAI's data terms, linked where an admin connects an AI provider and opened only when the admin follows it: never fetched.",
  },
  {
    url: /^https:\/\/privacy\.claude\.com\/en\/articles\/7996866-how-long-do-you-store-my-organization-s-data$/,
    files: /\.js$/,
    reason:
      "Anthropic's data terms, linked where an admin connects an AI provider and opened only when the admin follows it: never fetched.",
  },
  {
    url: /^https?:\/\/\.$/,
    files: /\.js$/,
    reason:
      "The scheme alone at the end of a sentence, in the texts on what an assistant needs to connect and on a webhook's address: it names no host, never fetched.",
  },
  {
    url: /^https:\/\/example\.com$/,
    files: /\.js$/,
    reason:
      "The example in the contracts' description of where a webhook's address leads: text, never fetched.",
  },
  {
    url: "https://example.invalid",
    files: /\.test\.tsx?$/,
    reason: "A test's link address (a reserved .invalid name): text, never fetched.",
  },
  {
    url: "http://example.invalid",
    files: /\.test\.tsx?$/,
    reason: "A test's link address (a reserved .invalid name): text, never fetched.",
  },
  {
    // A template literal in the source, so the minified bundle holds `${<variable>}` for the repository.
    url: /^https:\/\/github\.com\/\$\{\w+\}\/releases\/latest\/download\/install\.sh$/,
    files: /\.js$/,
    reason:
      "The install script's one-liner Settings › Updates shows the admin to copy and run on the server: text, never fetched by the browser.",
  },
  {
    // A template literal in the source, so the minified bundle holds `${<variable>}` for the repository and the commit.
    url: /^https:\/\/github\.com\/\$\{\w+\}\/commit\/\$\{\w+\}$/,
    files: /\.js$/,
    reason:
      "The running commit's link in Settings › Updates, opened only when the admin follows it: never fetched.",
  },
  {
    // A template literal in the source, so the minified bundle holds `${<variable>}` for the repository.
    url: /^https:\/\/github\.com\/\$\{\w+\}\/blob\/main\/docs\/installation\/git-mode\.md$/,
    files: /\.js$/,
    reason:
      "The git mode guide's link beside a failed check in Settings › Updates, opened only when the admin follows it: never fetched.",
  },
  {
    url: "https://github.com/maplibre/maplibre-gl-js/blob/",
    files: MAPLIBRE_SCRIPT,
    reason: "MapLibre GL JS's licence banner comment: text, never fetched.",
  },
  {
    url: "https://github.com/mapbox/mapbox-gl-js/issues/2907",
    files: MAPLIBRE_SCRIPT,
    reason: "The link in MapLibre's too-many-glyphs console warning: text, never fetched.",
  },
  {
    url: "https://wiki.openstreetmap.org/wiki/This_map_requires_WebGL",
    files: MAPLIBRE_SCRIPT,
    reason: "The link in MapLibre's no-WebGL error message: text, never fetched.",
  },
  {
    url: "http://www.w3.org/1999/xhtml",
    files: MAPLIBRE_SCRIPT,
    reason: "The XHTML namespace MapLibre's HTML sanitiser compares elements with: never fetched.",
  },
  {
    url: "https://maplibre.invalid/",
    files: MAPLIBRE_SCRIPT,
    reason:
      "MapLibre's HTML sanitiser's placeholder base for new URL() (a reserved .invalid name): never fetched.",
  },
  {
    url: "https://maplibre.org/",
    files: MAPLIBRE_SCRIPT,
    reason:
      "The address of MapLibre's logo and attribution link, opened only when the member follows it: never fetched.",
  },
  {
    url: "http://www.w3.org/2000/svg",
    files: /^assets\/maplibre-[\w-]+\.css$/,
    reason:
      "The SVG namespace (xmlns) of the data: URI icons in MapLibre's control styles: an identifier never fetched.",
  },
  {
    url: "https://tailwindcss.com",
    files: /\.css$/,
    reason: "Tailwind's licence banner comment in the compiled CSS: text, never fetched.",
  },
  {
    url: "https://openfontlicense.org",
    files: /fonts\/OFL\.txt$/,
    reason: "The licence text of the bundled Geist fonts.",
  },
  {
    url: "https://github.com/vercel/geist-font",
    files: /fonts\/OFL\.txt$/,
    reason: "The copyright line of the Geist fonts' licence.",
  },
];

const URL_PATTERN = /https?:\/\/[^\s"'`()<>\\,]+/gi;

function filesUnder(root: string): string[] {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"),
    );
}

function matchesAllowedUrl(url: string, allowed: string | RegExp): boolean {
  return typeof allowed === "string" ? url.startsWith(allowed) : allowed.test(url);
}

/** Every CDN host and disallowed URL in the folder's text files, as "file: match". */
function offenders(root: string, isText: (file: string, contents: Buffer) => boolean): string[] {
  const found: string[] = [];
  for (const file of filesUnder(root)) {
    const contents = readFileSync(path.join(root, file));
    if (!isText(file, contents)) continue;
    const text = contents.toString("utf8");
    for (const host of CDN_HOSTS) {
      const match = host.exec(text);
      if (match !== null) found.push(`${file}: CDN host ${match[0]}`);
    }
    for (const [url] of text.matchAll(URL_PATTERN)) {
      const allowed = ALLOWED_URLS.some(
        (entry) => matchesAllowedUrl(url, entry.url) && entry.files.test(file),
      );
      if (!allowed) found.push(`${file}: ${url}`);
    }
  }
  return found;
}

describe("no CDN or off-origin URL", () => {
  it("in packages/design-system/src", () => {
    expect(
      filesUnder(packageSource).filter((file) => PACKAGE_TEXT.test(file)).length,
    ).toBeGreaterThan(0);
    expect(offenders(packageSource, (file) => PACKAGE_TEXT.test(file))).toEqual([]);
  });

  // The build writes apps/web/dist (the Tests stage runs `pnpm build` first); without it this checks nothing.
  it.runIf(existsSync(webDist))("in the built apps/web/dist, when present", () => {
    expect(filesUnder(webDist).length).toBeGreaterThan(0);
    // Every file but binary ones (fonts, images), which hold a NUL byte.
    expect(offenders(webDist, (_file, contents) => !contents.includes(0))).toEqual([]);
  });

  it("every allowed URL has a reason", () => {
    expect(
      ALLOWED_URLS.filter((entry) => entry.reason.trim() === "").map((entry) => entry.url),
    ).toEqual([]);
  });
});
