/** A device as a member recognises it: its browser and its system, each when the user agent says. */
export interface DeviceDescription {
  readonly browser: string | undefined;
  readonly system: string | undefined;
}

interface Pattern {
  readonly name: string;
  readonly test: RegExp;
}

// Order matters: most browsers also say "Chrome" or "Safari", so the ones built on them come first.
const browsers: readonly Pattern[] = [
  { name: "Edge", test: /\bEdg(?:e|A|iOS)?\// },
  { name: "Opera", test: /\b(?:OPR|Opera|OPT)\// },
  { name: "Samsung Internet", test: /\bSamsungBrowser\// },
  { name: "Vivaldi", test: /\bVivaldi\// },
  { name: "Firefox", test: /\b(?:Firefox|FxiOS)\// },
  { name: "Chrome", test: /\b(?:Chrome|CriOS)\// },
  { name: "Safari", test: /\bVersion\/[\d.]+.*\bSafari\// },
];

// iPads ask for desktop pages, so an iPad that says "Macintosh" reads as macOS.
const systems: readonly Pattern[] = [
  { name: "iPadOS", test: /\biPad\b/ },
  { name: "iOS", test: /\b(?:iPhone|iPod)\b/ },
  { name: "Android", test: /\bAndroid\b/ },
  { name: "ChromeOS", test: /\bCrOS\b/ },
  { name: "Windows", test: /\bWindows\b/ },
  { name: "macOS", test: /\bMac OS X\b|\bMacintosh\b/ },
  { name: "Linux", test: /\bLinux\b/ },
];

function firstMatch(patterns: readonly Pattern[], userAgent: string): string | undefined {
  return patterns.find((pattern) => pattern.test.test(userAgent))?.name;
}

/**
 * The browser and system a user agent names, such as Firefox and Windows. A small reading of the
 * common ones, enough to tell a member's devices apart; anything else is left undefined.
 */
export function describeDevice(userAgent: string | null): DeviceDescription {
  if (userAgent === null) return { browser: undefined, system: undefined };
  return { browser: firstMatch(browsers, userAgent), system: firstMatch(systems, userAgent) };
}
