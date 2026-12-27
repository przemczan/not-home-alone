import { aiProviderChangeSchema, problemTypes, type AiProvider } from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, stubApi, type ApiCall } from "./test-app.tsx";

const url = "/api/v1/integrations/ai-provider";
const passed = { passed: true, milliseconds: 1240, failure: null };

const atHome: AiProvider = {
  kind: "openai-compatible",
  address: "http://192.168.1.20:11434/v1",
  homeNetwork: true,
  keySet: true,
  model: "qwen3:14b",
  on: true,
  modules: ["calendar", "shopping-list", "tasks"],
  childrenMayUse: false,
  tested: true,
  needsAdmin: null,
};

function open(
  provider: AiProvider | null,
  overrides: Record<string, (call: ApiCall) => unknown> = {},
) {
  let saved = provider;
  const calls = stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/members": () => ({ members: [] }),
    "GET /api/v1/modules": () => ({ modules: [] }),
    "GET /api/v1/integrations/connections": () => ({ connections: [] }),
    [`GET ${url}`]: () => ({ provider: saved }),
    [`PUT ${url}`]: ({ body }) => {
      const { key, ...fields } = aiProviderChangeSchema.parse(body);
      saved = {
        ...fields,
        keySet: key === undefined ? saved?.keySet === true : key !== null,
        tested: true,
        needsAdmin: null,
      };
      return { provider: saved };
    },
    [`POST ${url}/test`]: () => passed,
    ...overrides,
  });
  const bodies = (method: string, path = url) =>
    calls.filter((call) => call.method === method && call.path === path).map(({ body }) => body);
  return { bodies, ...renderApp("/settings/integrations") };
}

const section = () => screen.findByRole("region", { name: "AI provider" });

async function openChange(user: ReturnType<typeof open>["user"]) {
  await user.click(await within(await section()).findByRole("button", { name: "Change" }));
  return within(await screen.findByRole("dialog", { name: "Change the AI provider" }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Settings › Integrations › AI provider", () => {
  it("connects Claude, turned on only after a passed test of the very connection", async () => {
    const { bodies, user } = open(null, {
      [`POST ${url}/models`]: () => ({
        models: [{ id: "claude-haiku-5-5", name: "Claude Haiku 5.5" }],
        failure: null,
      }),
    });
    await user.click(await screen.findByRole("button", { name: "Connect a provider" }));
    const form = within(await screen.findByRole("dialog", { name: "Connect an AI provider" }));

    await user.click(form.getByRole("button", { name: "Test" }));
    expect(form.getByText("Type the key.")).toBeInTheDocument();
    expect(form.getByText("Choose or type a model.")).toBeInTheDocument();

    await user.type(form.getByLabelText("Key"), "sk-ant-1");
    await user.click(form.getByRole("button", { name: "List the models" }));
    await user.click(await screen.findByRole("option", { name: /Claude Haiku 5\.5/ }));
    await user.click(form.getByRole("button", { name: "Test" }));
    expect(await form.findByText(/came back as a shopping item in 1\.2 seconds/)).toBeVisible();

    // Any change to the connection needs a test of its own.
    await user.type(form.getByLabelText("Key"), "2");
    expect(form.queryByText("It works")).not.toBeInTheDocument();
    expect(form.queryByRole("button", { name: "Turn it on" })).not.toBeInTheDocument();
    await user.click(form.getByRole("button", { name: "Test" }));
    await user.click(await form.findByRole("button", { name: "Turn it on" }));

    expect(
      await screen.findByText("Claude is on. “Just say it” now shows on Today."),
    ).toBeInTheDocument();
    const connection = {
      kind: "claude",
      address: null,
      homeNetwork: false,
      key: "sk-ant-12",
      model: "claude-haiku-5-5",
    };
    expect(bodies("POST", `${url}/test`).at(-1)).toEqual(connection);
    expect(bodies("PUT")).toEqual([
      {
        ...connection,
        on: true,
        modules: ["calendar", "shopping-list", "tasks"],
        childrenMayUse: false,
      },
    ]);
  });

  it("keeps the saved key for its address only, and saves a provider that is on once it passes", async () => {
    const { bodies, user } = open(atHome);
    const form = await openChange(user);
    const cleared = "The saved key was cleared, so that it never goes to a new address.";
    const address = form.getByLabelText("Address");

    await user.clear(address);
    await user.click(address);
    await user.paste("http://models.example.com/v1");
    expect(form.getByText(cleared)).toBeInTheDocument();
    await user.click(form.getByRole("checkbox", { name: "This address is in my home network" }));
    await user.click(form.getByRole("button", { name: "Test" }));
    expect(form.getByText(/works only in the home network/)).toBeInTheDocument();
    expect(form.getByText("Sentences go to models.example.com")).toBeInTheDocument();

    await user.click(form.getByRole("radio", { name: "Claude" }));
    expect(form.getByText(cleared)).toBeInTheDocument();
    await user.click(form.getByRole("radio", { name: "OpenAI-compatible" }));

    await user.click(form.getByRole("checkbox", { name: "This address is in my home network" }));
    await user.clear(form.getByLabelText("Address"));
    await user.click(form.getByLabelText("Address"));
    await user.paste(`${String(atHome.address)}/`);
    expect(form.queryByText(cleared)).not.toBeInTheDocument();
    await user.click(form.getByRole("button", { name: "Test" }));

    expect(await screen.findByText("qwen3:14b saved")).toBeInTheDocument();
    const { kind, homeNetwork, model, on, modules, childrenMayUse } = atHome;
    const connection = { kind, address: atHome.address, homeNetwork, model };
    expect(bodies("POST", `${url}/test`)).toEqual([connection]);
    expect(bodies("PUT")).toEqual([{ ...connection, on, modules, childrenMayUse }]);
  });

  it("stops a test without an error, and says why one failed", async () => {
    const stopped = Promise.withResolvers<never>();
    const answers = [
      () => stopped.promise,
      () => ({ passed: false, milliseconds: 5, failure: "unreachable" }),
      () => problem(problemTypes.rateLimited, 429),
    ];
    const { bodies, user } = open(atHome, { [`POST ${url}/test`]: () => answers.shift()?.() });
    const form = await openChange(user);

    await user.click(form.getByRole("button", { name: "Test" }));
    expect(await form.findByText("Trying “buy milk”")).toBeInTheDocument();
    await user.click(form.getByRole("button", { name: "Stop" }));
    stopped.reject(new DOMException("Aborted", "AbortError"));
    await waitFor(() => {
      expect(form.queryByText("Trying “buy milk”")).not.toBeInTheDocument();
    });
    expect(form.queryByRole("alert")).not.toBeInTheDocument();

    await user.click(form.getByRole("button", { name: "Test" }));
    expect(await form.findByText("No answer from 192.168.1.20")).toBeInTheDocument();
    await user.click(form.getByRole("button", { name: "Test" }));
    expect(await form.findByText(/Too many attempts/)).toBeInTheDocument();
    expect(bodies("PUT")).toEqual([]);
  });

  it("sends everything with each switch and module, and can be removed once off", async () => {
    const { bodies, user } = open(
      { ...atHome, needsAdmin: { reason: "key-refused", since: "2026-12-03T08:15:00.000Z" } },
      { [`DELETE ${url}`]: () => new Response(null, { status: 204 }) },
    );
    const card = within(await section());
    expect(await card.findByText(/^qwen3:14b has refused the key since/)).toBeInTheDocument();

    await user.click(card.getByRole("switch", { name: "Children may use it" }));
    await user.click(card.getByRole("button", { name: "tasks" }));
    await user.click(card.getByRole("switch", { name: "Turned on" }));
    const { kind, address, homeNetwork, model } = atHome;
    const all = { kind, address, homeNetwork, model, modules: atHome.modules, on: true };
    const modules = ["calendar", "shopping-list"];
    await waitFor(() => {
      expect(bodies("PUT")).toEqual([
        { ...all, childrenMayUse: true },
        { ...all, childrenMayUse: true, modules },
        { ...all, childrenMayUse: true, modules, on: false },
      ]);
    });

    await user.click(await card.findByRole("button", { name: "Remove the provider" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Remove qwen3:14b as the AI provider?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Remove the provider" }));
    expect(await screen.findByText("qwen3:14b removed")).toBeInTheDocument();
    expect(await card.findByText("Not connected")).toBeInTheDocument();
  });
});
