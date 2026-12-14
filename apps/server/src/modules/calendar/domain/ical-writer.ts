// RFC 5545's text form, written by hand so the feed is the same bytes for the same data: content
// lines ended by CRLF, folded at 75 octets, TEXT values escaped. Nothing here knows an event.

/** RFC 5545 §3.1: every content line ends with CRLF. */
export const CRLF = "\r\n";
/** RFC 5545 §3.1: a line is at most 75 octets, the line break left out. */
const MAX_LINE_OCTETS = 75;
/** A folded line goes on after CRLF and one space, which counts in its 75 octets. */
const FOLD = `${CRLF} `;
/** Control characters RFC 5545 refuses in a value, tab left in; a line break is escaped before. */
// oxlint-disable-next-line eslint/no-control-regex -- matching them is the point.
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000A-\u001F\u007F]/gu;
const LINE_BREAK = /\r\n|\r|\n/gu;

/** A property's parameters by name, such as `{ TZID: "Europe/Warsaw" }`, in the order written. */
export type Parameters = Readonly<Record<string, string>>;

/** A TEXT value as RFC 5545 §3.3.11 writes it: `\`, `;` and `,` escaped, a line break as `\n`. */
export function escapeText(text: string): string {
  return text
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replaceAll(LINE_BREAK, "\\n")
    .replaceAll(CONTROL_CHARACTERS, "");
}

/** A content line, unfolded: `NAME;PARAM=value:value`. The value is written as given. */
export function property(name: string, value: string, parameters: Parameters = {}): string {
  const written = Object.entries(parameters)
    .map(([parameter, parameterValue]) => `;${parameter}=${quotedIfNeeded(parameterValue)}`)
    .join("");
  return `${name}${written}:${value}`;
}

/** A content line with a TEXT value, escaped. */
export function textProperty(name: string, text: string, parameters: Parameters = {}): string {
  return property(name, escapeText(text), parameters);
}

/** A component's lines between its BEGIN and END lines. */
export function component(name: string, body: readonly string[]): string[] {
  return [`BEGIN:${name}`, ...body, `END:${name}`];
}

/** The calendar's text: each line folded, each ended by CRLF, the last too. */
export function serialize(lines: readonly string[]): string {
  return lines.map(foldLine).join(CRLF) + CRLF;
}

/**
 * The line folded at 75 octets of UTF-8, each part after the first starting with one space
 * (RFC 5545 §3.1). A character is never split across lines, as its octets go together.
 */
export function foldLine(line: string): string {
  const parts: string[] = [];
  let current = "";
  let octets = 0;
  let limit = MAX_LINE_OCTETS;
  for (const character of line) {
    const size = utf8Octets(character);
    if (octets + size > limit) {
      parts.push(current);
      current = "";
      octets = 0;
      limit = MAX_LINE_OCTETS - 1;
    }
    current += character;
    octets += size;
  }
  parts.push(current);
  return parts.join(FOLD);
}

/**
 * The content lines of text another writer made, unfolded, whatever its line ends: so they can be
 * written again with this writer's own.
 */
export function unfoldLines(text: string): string[] {
  const lines: string[] = [];
  for (const line of text.split(LINE_BREAK)) {
    const continues = line.startsWith(" ") || line.startsWith("\t");
    if (continues && lines.length > 0) lines[lines.length - 1] += line.slice(1);
    else if (line !== "") lines.push(line);
  }
  return lines;
}

/** A day, `YYYY-MM-DD`, as a DATE value: `YYYYMMDD`. */
export function dateValue(date: string): string {
  return date.slice(0, 10).replaceAll("-", "");
}

/** A wall-clock time, `YYYY-MM-DDTHH:mm`, as a local DATE-TIME value: `YYYYMMDDTHHmm00`. */
export function localDateTimeValue(local: string): string {
  return `${dateValue(local)}T${local.slice(11, 13)}${local.slice(14, 16)}00`;
}

/** A moment as a UTC DATE-TIME value, `YYYYMMDDTHHmmssZ`, its milliseconds dropped. */
export function utcDateTimeValue(moment: Date): string {
  return `${moment.toISOString().slice(0, 19).replaceAll("-", "").replaceAll(":", "")}Z`;
}

/** A parameter value in double quotes when it holds `:`, `;` or `,`; a double quote can't be in one. */
function quotedIfNeeded(value: string): string {
  const safe = value.replaceAll('"', "").replaceAll(CONTROL_CHARACTERS, "");
  return /[:;,]/u.test(safe) ? `"${safe}"` : safe;
}

function utf8Octets(character: string): number {
  const codePoint = character.codePointAt(0) ?? 0;
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  return codePoint < 0x10000 ? 3 : 4;
}
