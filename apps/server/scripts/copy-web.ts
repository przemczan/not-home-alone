// Copies the built web app into the server's build, where dist/main.js serves it from dist/web/.
import { cpSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../../web/dist/", import.meta.url));
const target = fileURLToPath(new URL("../dist/web/", import.meta.url));

if (!existsSync(join(source, "index.html"))) {
  process.stderr.write(
    `The web app is not built: ${source} has no index.html. Build @nothomealone/web first.\n`,
  );
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
process.stdout.write(`Copied the web app to ${target}\n`);
