declare module "wawoff2" {
  /** Decodes a WOFF2 font to the TrueType or OpenType font it holds. */
  export function decompress(woff2: Uint8Array): Promise<Uint8Array>;
}
