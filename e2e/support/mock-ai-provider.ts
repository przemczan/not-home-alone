import { createServer, type Server } from "node:http";
import { text } from "node:stream/consumers";
import { fileURLToPath } from "node:url";
import { PORT } from "./instance.ts";

// An OpenAI-compatible service for the end-to-end tests, as a model at home answers
// (docs/integrations/ai-provider.md): one model, which finds the same things in every sentence but
// the connection test's. playwright.config.ts starts it with `node e2e/support/mock-ai-provider.ts`.

/** The port the stub listens on, after the mock Apple provider's. */
export const MOCK_AI_PORT = PORT + 4;

/** The base address an admin connects. */
export const MOCK_AI_ADDRESS = `http://127.0.0.1:${String(MOCK_AI_PORT)}/v1`;

/** The one model the stub lists. */
export const MOCK_AI_MODEL = "e2e-model";

/** What the stub finds in a sentence: an event tomorrow, an item, and a task for nobody known. */
export const MOCK_AI_FINDS = {
  event: "Dentysta e2e",
  item: "Mleko e2e",
  task: "Telefon do hydraulika e2e",
  taskPerson: "Kunegunda",
} as const;

const DAY_MS = 86_400_000;

const nothingSaid = {
  date: "",
  time: "",
  endDate: "",
  endTime: "",
  place: "",
  quantity: 0,
  unit: "none",
  people: [] as readonly string[],
};

function suggestionsFor(body: string): readonly object[] {
  // The connection test's own sentence, which must come back as a shopping item.
  if (body.includes("buy milk")) return [{ ...nothingSaid, kind: "shopping-item", title: "milk" }];
  const { event, item, task, taskPerson } = MOCK_AI_FINDS;
  const tomorrow = new Date(Date.now() + DAY_MS).toISOString().slice(0, 10);
  return [
    { ...nothingSaid, kind: "event", title: event, date: tomorrow, time: "17:00" },
    { ...nothingSaid, kind: "shopping-item", title: item },
    { ...nothingSaid, kind: "task", title: task, people: [taskPerson] },
  ];
}

/** Starts the stub; answers the server, to close. */
export async function startMockAiProvider(port: number = MOCK_AI_PORT): Promise<Server> {
  const server = createServer((request, response) => {
    const answer = (status: number, body: object): void => {
      response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify(body));
    };
    if (request.method === "GET" && request.url === "/v1/models") {
      answer(200, { object: "list", data: [{ id: MOCK_AI_MODEL, object: "model" }] });
      return;
    }
    if (request.method !== "POST" || request.url !== "/v1/chat/completions") {
      answer(404, { error: { message: "Not found" } });
      return;
    }
    const answerSentence = async (): Promise<void> => {
      const content = JSON.stringify({ suggestions: suggestionsFor(await text(request)) });
      answer(200, {
        object: "chat.completion",
        model: MOCK_AI_MODEL,
        choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
      });
    };
    void answerSentence();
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
  const server = await startMockAiProvider();
  console.log(`Mock AI provider at ${MOCK_AI_ADDRESS}`);
  const stop = (): void => {
    server.close();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
