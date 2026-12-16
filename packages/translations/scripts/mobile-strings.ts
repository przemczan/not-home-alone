/**
 * Converts the i18next JSON in `locales/<language>/<namespace>.json` into Compose Multiplatform
 * string resources (docs/mobile-app/decisions/0007-translations-on-mobile.md), committed under
 * apps/mobile/shared/src/commonMain/composeResources/, and each text's argument names in order into
 * a Kotlin map, so the app fills a text whose arguments come by name, such as a notification's.
 *
 * Usage: pnpm translations:mobile
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export interface Texts {
  readonly [key: string]: string | Texts;
}

/** The texts of one language by namespace (the file's name without `.json`). */
export type Namespaces = Readonly<Record<string, Texts>>;

export interface Locales {
  /** The default language: every text the app has is in it. */
  readonly en: Namespaces;
  readonly pl: Namespaces;
}

export type MobileLanguage = keyof Locales;
const MOBILE_LANGUAGES: readonly MobileLanguage[] = ["en", "pl"];

const PLURAL_CATEGORIES = ["zero", "one", "two", "few", "many", "other"] as const;
type PluralCategory = (typeof PLURAL_CATEGORIES)[number];
/** A plural's category, or `string` for a text with no plural forms. */
type Form = PluralCategory | "string";

interface Entry {
  /** The key in the JSON, for messages: `<namespace>.<path>`, plural suffix dropped. */
  readonly key: string;
  readonly isPlural: boolean;
  /** One text for a string, one per category for a plural. */
  readonly forms: Map<Form, string>;
}

type Entries = Map<string, Entry>;

const PLACEHOLDER = /\{\{\s*([^,}\s]+)\s*(?:,\s*([^}]*?))?\s*\}\}/g;
/** Formatters whose value the app formats itself for the member's language, passed as a string. */
const APP_FORMATTED: ReadonlySet<string> = new Set(["number", "datetime"]);
const PLURAL_SUFFIX = new RegExp(`_(${PLURAL_CATEGORIES.join("|")})$`);

function snakeCase(segment: string): string {
  return segment
    .replaceAll("-", "_")
    .replaceAll(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase();
}

function isPluralCategory(value: string): value is PluralCategory {
  return (PLURAL_CATEGORIES as readonly string[]).includes(value);
}

function addForm(entries: Entries, name: string, key: string, form: Form, text: string) {
  const isPlural = form !== "string";
  const existing = entries.get(name);
  if (existing === undefined) {
    entries.set(name, { key, isPlural, forms: new Map([[form, text]]) });
    return;
  }
  if (existing.isPlural !== isPlural) {
    throw new Error(`"${existing.key}" and "${key}" both give the resource name "${name}"`);
  }
  existing.forms.set(form, text);
}

function collect(entries: Entries, namespace: string, texts: Texts, parents: string[]): void {
  for (const [key, value] of Object.entries(texts)) {
    if (typeof value === "object") {
      collect(entries, namespace, value, [...parents, key]);
      continue;
    }
    const suffix = PLURAL_SUFFIX.exec(key)?.[1];
    const form: Form = suffix !== undefined && isPluralCategory(suffix) ? suffix : "string";
    const base = form === "string" ? key : key.slice(0, -form.length - 1);
    const dotted = [namespace, ...parents, base].join(".");
    // An i18next context key (`body_timed`) becomes a resource of its own (`…_body_timed`): the
    // app picks it by context in code.
    const name = [namespace, ...parents, base].map(snakeCase).join("_");
    const existing = entries.get(name);
    if (existing !== undefined && existing.key !== dotted) {
      throw new Error(`"${existing.key}" and "${dotted}" both give the resource name "${name}"`);
    }
    addForm(entries, name, dotted, form, value);
  }
}

function entriesOf(namespaces: Namespaces): Entries {
  const entries: Entries = new Map();
  for (const [namespace, texts] of Object.entries(namespaces)) {
    collect(entries, namespace, texts, []);
  }
  return entries;
}

/**
 * One argument of a text, as the app passes it: its name, and how the app formats its value first, a
 * `datetime` with the options i18next would format it with.
 */
export interface TextArgument {
  readonly name: string;
  readonly format: "plain" | "number" | "datetime";
  readonly options?: string;
}

const DATETIME_OPTIONS = /^datetime\s*\((.*)\)$/;

function argumentOf(name: string, formatter: string | undefined): TextArgument {
  const formatterName = formatter?.split("(")[0]?.trim();
  if (formatterName === undefined || formatter === undefined) return { name, format: "plain" };
  if (formatterName === "number") return { name, format: "number" };
  const options = DATETIME_OPTIONS.exec(formatter.trim())?.[1]?.trim();
  return options === undefined || options === ""
    ? { name, format: "datetime" }
    : { name, format: "datetime", options };
}

/** The placeholders of a text in order, failing on what Compose can't express. */
function placeholders(text: string, key: string): TextArgument[] {
  if (text.includes("$t(")) throw new Error(`"${key}" nests another text with $t()`);
  return [...text.matchAll(PLACEHOLDER)].map(([, name = "", formatter]) => {
    const formatterName = formatter?.split("(")[0]?.trim();
    if (formatterName !== undefined && !APP_FORMATTED.has(formatterName)) {
      throw new Error(
        `"${key}" uses the formatter "${formatterName}"; only ${[...APP_FORMATTED].join(" and ")} are supported`,
      );
    }
    return argumentOf(name, formatter);
  });
}

/** The English text's arguments in order: a plural's `other` form first, then the rest. */
function argumentsOf(entry: Entry): TextArgument[] {
  const forms = [...entry.forms].toSorted(
    ([a], [b]) => Number(b === "other") - Number(a === "other"),
  );
  const found = new Map<string, TextArgument>();
  for (const argument of forms.flatMap(([, text]) => placeholders(text, entry.key))) {
    if (!found.has(argument.name)) found.set(argument.name, argument);
  }
  return [...found.values()];
}

function argumentOrder(entry: Entry): string[] {
  return argumentsOf(entry).map((argument) => argument.name);
}

/**
 * Escapes a literal part of a text for a Compose resource. Compose reads only `\\`, `\n`, `\t` and
 * `\uXXXX` besides XML's entities, unlike Android's res/: `\'`, `\"`, `%%`, `\@` and `\?` would show
 * as written.
 */
function escapeLiteral(text: string): string {
  return text.replaceAll(/[&<>\\\n]/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "\n":
        return "\\n";
      default:
        return "\\\\";
    }
  });
}

/**
 * `{{name}}` becomes the positional argument `%N$s`, N the name's place in the English text.
 * `{{count}}` in a plural is `%N$d`. `{{x, number}}` and `{{x, datetime(…)}}` are always strings:
 * the app formats numbers and dates itself for the member's language, so `{{count, number}}` in a
 * plural is `%N$s`, with the quantity passed to pluralStringResource separately.
 */
function convertText(text: string, entry: Entry, order: readonly string[], key: string): string {
  placeholders(text, key);
  let result = "";
  let position = 0;
  for (const match of text.matchAll(PLACEHOLDER)) {
    const [whole, name = "", formatter] = match;
    const index = order.indexOf(name);
    if (index < 0) throw new Error(`"${key}" names {{${name}}}, which the English text doesn't`);
    const type = entry.isPlural && name === "count" && formatter === undefined ? "d" : "s";
    result += escapeLiteral(text.slice(position, match.index));
    result += `%${index + 1}$${type}`;
    position = match.index + whole.length;
  }
  return result + escapeLiteral(text.slice(position));
}

function renderEntry(name: string, entry: Entry, order: readonly string[]): string[] {
  if (!entry.isPlural) {
    const text = convertText(entry.forms.get("string") ?? "", entry, order, entry.key);
    return [`  <string name="${name}">${text}</string>`];
  }
  const items = PLURAL_CATEGORIES.flatMap((category) => {
    const text = entry.forms.get(category);
    if (text === undefined) return [];
    return [
      `    <item quantity="${category}">${convertText(text, entry, order, entry.key)}</item>`,
    ];
  });
  return [`  <plurals name="${name}">`, ...items, "  </plurals>"];
}

const HEADER = [
  '<?xml version="1.0" encoding="utf-8"?>',
  "<!-- Generated by `pnpm translations:mobile` from packages/translations/locales. Do not edit by hand. -->",
  "<resources>",
];

/** Both languages' resource documents, `en` being `values/strings.xml` and `pl` `values-pl/strings.xml`. */
export function convertLocales(locales: Locales): Record<MobileLanguage, string> {
  const english = entriesOf(locales.en);
  const polish = entriesOf(locales.pl);
  const orders = new Map([...english].map(([name, entry]) => [name, argumentOrder(entry)]));

  for (const [name, entry] of polish) {
    const reference = english.get(name);
    if (reference === undefined) {
      throw new Error(`"${entry.key}" is in Polish only; English is the default and must have it`);
    }
    if (reference.isPlural && !entry.isPlural) {
      // i18next uses a plain key for every count, as a plural's `other` form alone does.
      polish.set(name, {
        ...entry,
        isPlural: true,
        forms: new Map([["other", entry.forms.get("string") ?? ""]]),
      });
    } else if (reference.isPlural !== entry.isPlural) {
      throw new Error(`"${entry.key}" is a plural in one language and a string in the other`);
    }
  }

  const render = (entries: Entries): string => {
    const lines = [...entries]
      .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .flatMap(([name, entry]) => renderEntry(name, entry, orders.get(name) ?? []));
    return [...HEADER, ...lines, "</resources>", ""].join("\n");
  };
  return { en: render(english), pl: render(polish) };
}

/** A Kotlin string literal of [text]. */
function kotlinString(text: string): string {
  return `"${text.replaceAll(/[\\"$]/g, (character) => `\\${character}`)}"`;
}

/** Each format as the app's Kotlin `ArgumentFormat`, none for a plain argument. */
const KOTLIN_FORMATS: Record<TextArgument["format"], (options: string) => string | undefined> = {
  plain: () => undefined,
  number: () => "ArgumentFormat.Number",
  datetime: (options) => `ArgumentFormat.DateTime(${kotlinString(options)})`,
};

function kotlinArgument(argument: TextArgument): string {
  const name = kotlinString(argument.name);
  const format = KOTLIN_FORMATS[argument.format](argument.options ?? "");
  return format === undefined ? `TextArgument(${name})` : `TextArgument(${name}, ${format})`;
}

const KOTLIN_MAX_LINE = 140;

function kotlinEntry(name: string, textArguments: readonly TextArgument[]): string[] {
  const values = textArguments.map(kotlinArgument);
  const line = `        ${kotlinString(name)} to listOf(${values.join(", ")}),`;
  if (line.length <= KOTLIN_MAX_LINE) return [line];
  return [
    `        ${kotlinString(name)} to`,
    "            listOf(",
    ...values.map((value) => `                ${value},`),
    "            ),",
  ];
}

/**
 * The Kotlin source of `textArguments`: each English text's arguments in the order of its `%N$s`
 * placeholders, by resource name, so the app fills a text whose arguments come by name, such as a
 * notification's params. Texts without arguments are left out.
 */
export function convertArguments(locales: Locales): string {
  const entries = [...entriesOf(locales.en)]
    .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, entry]) => [name, argumentsOf(entry)] as const)
    .filter(([, textArguments]) => textArguments.length > 0);
  return [
    "// Generated by `pnpm translations:mobile` from packages/translations/locales. Do not edit by hand.",
    "package com.nothomealone.text",
    "",
    "/** The arguments of each text that has any, by resource name, in the order its placeholders number them. */",
    "internal val textArguments: Map<String, List<TextArgument>> =",
    "    mapOf(",
    ...entries.flatMap(([name, textArguments]) => kotlinEntry(name, textArguments)),
    "    )",
    "",
  ].join("\n");
}

const PACKAGE_ROOT = path.resolve(import.meta.dirname, "..");
export const LOCALES_DIRECTORY = path.join(PACKAGE_ROOT, "locales");
const RESOURCES_DIRECTORY = path.resolve(
  PACKAGE_ROOT,
  "../../apps/mobile/shared/src/commonMain/composeResources",
);

/** Where each language's document is committed. */
export const OUTPUT_FILES: Readonly<Record<MobileLanguage, string>> = {
  en: path.join(RESOURCES_DIRECTORY, "values/strings.xml"),
  pl: path.join(RESOURCES_DIRECTORY, "values-pl/strings.xml"),
};

/** Where the texts' arguments, [convertArguments], are committed. */
export const ARGUMENTS_FILE = path.resolve(
  PACKAGE_ROOT,
  "../../apps/mobile/shared/src/commonMain/kotlin/com/nothomealone/text/TextArguments.kt",
);

function isTexts(value: unknown): value is Texts {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((text) => typeof text === "string" || isTexts(text))
  );
}

function parseTexts(json: string, file: string): Texts {
  const value: unknown = JSON.parse(json);
  if (!isTexts(value)) throw new Error(`${file} holds something other than nested texts`);
  return value;
}

function loadNamespaces(directory: string): Namespaces {
  const files = readdirSync(directory).filter((file) => file.endsWith(".json"));
  return Object.fromEntries(
    files
      .toSorted()
      .map((file) => [
        path.basename(file, ".json"),
        parseTexts(readFileSync(path.join(directory, file), "utf8"), file),
      ]),
  );
}

export function loadLocales(directory = LOCALES_DIRECTORY): Locales {
  return {
    en: loadNamespaces(path.join(directory, "en")),
    pl: loadNamespaces(path.join(directory, "pl")),
  };
}

function main(): void {
  const locales = loadLocales();
  const documents = convertLocales(locales);
  for (const language of MOBILE_LANGUAGES) {
    mkdirSync(path.dirname(OUTPUT_FILES[language]), { recursive: true });
    writeFileSync(OUTPUT_FILES[language], documents[language]);
  }
  mkdirSync(path.dirname(ARGUMENTS_FILE), { recursive: true });
  writeFileSync(ARGUMENTS_FILE, convertArguments(locales));
}

if (import.meta.main) {
  main();
}
