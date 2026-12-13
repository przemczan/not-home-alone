import QRCode from "qrcode";
import type { QrCodeRenderer } from "../../ports/second-factor-crypto.ts";

/** Draws QR codes as SVG with `qrcode`, which needs no image library. */
export class SvgQrCodeRenderer implements QrCodeRenderer {
  async svgDataUrl(text: string): Promise<string> {
    const svg = await QRCode.toString(text, { type: "svg", errorCorrectionLevel: "M", margin: 2 });
    return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
  }
}
