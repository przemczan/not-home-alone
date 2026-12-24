import { Buffer } from "node:buffer";
import ICAL from "ical.js";

// ical.js refuses a whole file for one bad line, so the file is taken apart into components here
// and ical.js reads one property at a time. A line it can't read then costs only its own event,
// and only when the event's times or texts need that line.

/** A BEGIN…END block of a file: its own lines by property name, and the blocks inside it. */
export interface IcalComponent {
  readonly name: string;
  readonly lines: ReadonlyMap<string, readonly string[]>;
  readonly children: readonly IcalComponent[];
  /** False when its END, or that of a block inside it, is missing. */
  readonly complete: boolean;
}

export interface IcalProperty {
  readonly parameters: Readonly<Record<string, unknown>>;
  /** The value as ical.js reads it, such as a text without its escapes. */
  readonly value: unknown;
  /** The value as the file writes it; only for values that hold no colon, as times don't. */
  readonly writtenValue: string;
}

interface OpenComponent {
  readonly name: string;
  readonly lines: Map<string, string[]>;
  readonly children: OpenComponent[];
  complete: boolean;
}

const PROPERTY_NAME = /^[A-Za-z0-9-]+/;

/** The file's VCALENDARs, or undefined when it has none or ends inside one. */
export function calendarsIn(file: Uint8Array): readonly IcalComponent[] | undefined {
  const root = newComponent("");
  const open = [root];
  const close = (depth: number, complete: boolean): void => {
    const component = open[depth];
    if (component !== undefined) component.complete = complete;
    open.length = depth;
  };

  for (const line of contentLines(file)) {
    const name = PROPERTY_NAME.exec(line)?.[0].toUpperCase();
    if (name === undefined) continue;
    const current = open.at(-1) ?? root;
    if (name === "BEGIN") {
      const component = newComponent(blockName(line));
      const unendedEvent = open.findIndex((one) => one.name === "VEVENT");
      // Events don't nest, so the one before lacks its END.
      if (component.name === "VEVENT" && unendedEvent !== -1) close(unendedEvent, false);
      (open.at(-1) ?? root).children.push(component);
      open.push(component);
    } else if (name === "END") {
      const depth = open.findLastIndex((one) => one.name === blockName(line));
      if (depth > 0) close(depth, depth === open.length - 1);
    } else {
      const sameName = current.lines.get(name);
      if (sameName === undefined) current.lines.set(name, [line]);
      else sameName.push(line);
    }
  }

  const calendars = root.children.filter((component) => component.name === "VCALENDAR");
  return open.length > 1 || calendars.length === 0 ? undefined : calendars;
}

/** The component's properties with the name; throws for one ical.js can't read. */
export function propertiesOf(component: IcalComponent, name: string): IcalProperty[] {
  return (component.lines.get(name) ?? []).map(readProperty);
}

/** The component's first property with the name. */
export function propertyOf(component: IcalComponent, name: string): IcalProperty | undefined {
  const line = component.lines.get(name)?.[0];
  return line === undefined ? undefined : readProperty(line);
}

/** The first property's value as text, empty when there is none. */
export function textOf(component: IcalComponent, name: string): string {
  const value = propertyOf(component, name)?.value;
  return typeof value === "string" ? value.trim() : "";
}

function readProperty(line: string): IcalProperty {
  const [, parameters, , value]: [string, Record<string, unknown>, string, unknown] =
    ICAL.parse.property(line.trimEnd());
  return { parameters, value, writtenValue: line.slice(line.lastIndexOf(":") + 1).trim() };
}

function newComponent(name: string): OpenComponent {
  return { name, lines: new Map(), children: [], complete: false };
}

function blockName(line: string): string {
  return line
    .slice(line.indexOf(":") + 1)
    .trim()
    .toUpperCase();
}

/**
 * The file's lines with the folded ones joined. They are joined as bytes, before the text is
 * decoded, since a fold may fall inside a character (RFC 5545 §3.1).
 */
function contentLines(file: Uint8Array): string[] {
  const bytes = Buffer.from(file.buffer, file.byteOffset, file.byteLength).toString("latin1");
  const unfolded = Buffer.from(bytes.replaceAll(/\r?\n[ \t]/g, ""), "latin1");
  return new TextDecoder("utf-8").decode(unfolded).split(/\r\n|\n|\r/);
}
