/** The server's API as the family's members use it, for ios-family-server.ts and its demo data. */
export const LOOPBACK = "127.0.0.1";
export const SERVER_PORT = 8472;
export const PROXY_PORT = 8443;
export const PUBLIC_ORIGIN = `https://localhost:${String(PROXY_PORT)}`;

export interface Member {
  readonly id: string;
  readonly username: string;
  readonly password: string;
  readonly session: ApiSession;
}

/** The API as one member uses it, on a session of their own. */
export interface ApiSession {
  /** Answers the body, and throws unless it went well. */
  readonly call: (method: string, route: string, body?: unknown) => Promise<unknown>;
  /** Uploads a file whole; answers the stored file's id. */
  readonly upload: (name: string, mediaType: string, bytes: Buffer) => Promise<string>;
}

/** Calls the API as the web app does, keeping the session's cookies, or as the app does, with its `bearerToken`. */
export function apiSession(bearerToken?: string): ApiSession {
  const cookies = new Map<string, string>();
  const send = async (
    method: string,
    route: string,
    headers: Record<string, string>,
    body?: string | Uint8Array<ArrayBuffer>,
  ): Promise<Response> => {
    const response = await fetch(`http://${LOOPBACK}:${String(SERVER_PORT)}${route}`, {
      method,
      headers: {
        origin: PUBLIC_ORIGIN,
        "x-nha-request": "1",
        ...(bearerToken === undefined
          ? { cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; ") }
          : { authorization: `Bearer ${bearerToken}` }),
        ...headers,
      },
      ...(body === undefined ? {} : { body }),
    });
    if (!response.ok) {
      throw new Error(`${method} ${route}: ${String(response.status)} ${await response.text()}`);
    }
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = ""] = cookie.split(";");
      const equals = pair.indexOf("=");
      cookies.set(pair.slice(0, equals), pair.slice(equals + 1));
    }
    return response;
  };
  return {
    call: async (method, route, body) => {
      const jsonHeaders = { "content-type": "application/json" };
      const response = await (body === undefined
        ? send(method, `/api/v1${route}`, {})
        : send(method, `/api/v1${route}`, jsonHeaders, JSON.stringify(body)));
      const text = await response.text();
      return text === "" ? undefined : JSON.parse(text);
    },
    upload: async (name, mediaType, bytes) => {
      const tus = { "tus-resumable": "1.0.0" };
      const created = await send("POST", "/api/v1/uploads", {
        ...tus,
        "upload-length": String(bytes.length),
        "upload-metadata": `filename ${base64(name)},filetype ${base64(mediaType)}`,
      });
      const sent = await send(
        "PATCH",
        headerOf(created, "location"),
        { ...tus, "upload-offset": "0", "content-type": "application/offset+octet-stream" },
        Uint8Array.from(bytes),
      );
      return headerOf(sent, "upload-file-id");
    },
  };
}

function base64(text: string): string {
  return Buffer.from(text).toString("base64");
}

function headerOf(response: Response, name: string): string {
  const value = response.headers.get(name);
  if (value === null) throw new Error(`No ${name} in the answer`);
  return value;
}

/** A PDF of one page that says `text`, whole enough for the phone's own preview. */
export function pdfWith(text: string): Buffer {
  const drawing = `BT /F1 24 Tf 40 200 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${String(drawing.length)} >>\nstream\n${drawing}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${String(index + 1)} 0 obj\n${object}\nendobj\n`;
    return `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  const size = String(objects.length + 1);
  const table = `xref\n0 ${size}\n0000000000 65535 f \n${offsets.join("")}`;
  const trailer = `trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${String(pdf.length)}\n%%EOF\n`;
  return Buffer.from(pdf + table + trailer, "latin1");
}

export function listAt(value: unknown, key: string): readonly unknown[] {
  const found = valueAt(value, key);
  if (!Array.isArray(found)) throw new Error(`No list of ${key} in the answer`);
  return found;
}

export function valueAt(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? Object.getOwnPropertyDescriptor(value, key)?.value
    : undefined;
}

/** The text under the keys, one inside the other. */
export function textAt(value: unknown, ...keys: string[]): string {
  const found = keys.reduce(valueAt, value);
  if (typeof found !== "string") throw new Error(`No ${keys.join(".")} in the answer`);
  return found;
}
