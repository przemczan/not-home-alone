import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { PORT } from "./instance.ts";

// GitHub's latest-release API for the end-to-end tests, as the release check asks it
// (docs/installation/decisions/0020-release-check.md): one published release of one repository.
// The e2e server points its check here with UPDATE_CHECK_API_ORIGIN and UPDATE_CHECK_REPOSITORY,
// which the server allows outside production only. playwright.config.ts starts it with
// `node e2e/support/mock-github-release.ts`.

/** The port the stub listens on, after the mock OpenID provider's. */
export const MOCK_GITHUB_PORT = PORT + 2;

/** The stub's origin, which the server takes as GitHub's API origin. */
export const MOCK_GITHUB_ORIGIN = `http://127.0.0.1:${String(MOCK_GITHUB_PORT)}`;

/** The repository the server asks about; any other answers 404, as GitHub does. */
export const MOCK_GITHUB_REPOSITORY = "nothomealone-e2e/nothomealone";

/** The one release the stub answers, newer than any the tests run. */
export const MOCK_RELEASE_VERSION = "99.0.0";

/** Where the release's notes are on GitHub, as the screen links to them. */
export const MOCK_RELEASE_URL = `https://github.com/${MOCK_GITHUB_REPOSITORY}/releases/tag/v${MOCK_RELEASE_VERSION}`;

const LATEST_PATH = `/repos/${MOCK_GITHUB_REPOSITORY}/releases/latest`;

/** Starts the stub; answers the server, to close. */
export async function startMockGitHubRelease(port: number = MOCK_GITHUB_PORT): Promise<Server> {
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://stub").pathname;
    const found = request.method === "GET" && path === LATEST_PATH;
    response.writeHead(found ? 200 : 404, { "content-type": "application/json; charset=utf-8" });
    response.end(
      JSON.stringify(
        found
          ? {
              url: `https://api.github.com${LATEST_PATH.replace("/latest", "/1")}`,
              html_url: MOCK_RELEASE_URL,
              id: 1,
              tag_name: `v${MOCK_RELEASE_VERSION}`,
              name: MOCK_RELEASE_VERSION,
              draft: false,
              prerelease: false,
              created_at: "2026-12-01T10:00:00Z",
              published_at: "2026-12-01T12:00:00Z",
              assets: [],
              body: "## What's new\n\nA release the end-to-end tests find.",
            }
          : { message: "Not Found" },
      ),
    );
  });
  server.listen(port, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  return server;
}

// Run on its own, as playwright.config.ts does: listens until stopped.
if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const server = await startMockGitHubRelease();
  console.log(`Mock GitHub release API at ${MOCK_GITHUB_ORIGIN}`);
  const stop = (): void => {
    server.close();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
