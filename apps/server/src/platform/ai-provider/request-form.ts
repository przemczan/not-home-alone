/**
 * The forms of request a provider may take. Claude takes its own; OpenAI-compatible services differ
 * in how an answer is held to JSON and in the name of the limit on its length, so a test finds
 * which one works (docs/integrations/research/ai-apis.md).
 */
export const openAiRequestForms = [
  { key: "json-schema+max-completion-tokens", schema: true, limit: "max_completion_tokens" },
  { key: "json-schema+max-tokens", schema: true, limit: "max_tokens" },
  { key: "json-object+max-completion-tokens", schema: false, limit: "max_completion_tokens" },
  { key: "json-object+max-tokens", schema: false, limit: "max_tokens" },
] as const;

export type OpenAiRequestForm = (typeof openAiRequestForms)[number];

export const CLAUDE_REQUEST_FORM = "claude-messages";

export type RequestForm = OpenAiRequestForm["key"] | typeof CLAUDE_REQUEST_FORM;
