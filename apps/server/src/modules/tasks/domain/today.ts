const formats = new Map<string, Intl.DateTimeFormat>();

/** One formatter per zone, as building one is far slower than formatting with it. */
function formatIn(zone: string): Intl.DateTimeFormat {
  let format = formats.get(zone);
  if (format === undefined) {
    format = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formats.set(zone, format);
  }
  return format;
}

/** The date, `YYYY-MM-DD`, the wall clock of `zone` shows at `now`. */
export function todayIn(zone: string, now: Date): string {
  let year = "";
  let month = "";
  let day = "";
  for (const part of formatIn(zone).formatToParts(now)) {
    if (part.type === "year") year = part.value.padStart(4, "0");
    else if (part.type === "month") month = part.value;
    else if (part.type === "day") day = part.value;
  }
  return `${year}-${month}-${day}`;
}
