# Research: the OpenAI-compatible and Claude APIs

What "Just say it" needs from each API, from the official docs, read on
2026-12-26. It informs [ai-provider.md](../ai-provider.md) and is not the spec.

## OpenAI-compatible

- One call: `POST {base}/chat/completions`, with `Authorization: Bearer` when
  there is a key. OpenAI still supports it, though it recommends its newer
  Responses API for [new projects][responses].
- [The request][chat] has `model`, `messages` and `response_format`. The answer is
  in `choices[0].message.content`, a refusal in `message.refusal`, and
  `finish_reason: "length"` means it was cut.
- `max_tokens` is deprecated for `max_completion_tokens`. We didn't confirm that
  every local server knows the newer name, so the test tries both.
- [`json_schema`][structured] holds the answer to a schema; `json_object` only
  promises JSON, and is the fallback.
- `GET {base}/models` [lists the models][models].

| Local server | `json_schema` | Usual address | Key |
|---|---|---|---|
| [Ollama][ollama] | yes | `http://localhost:11434/v1` | ignored |
| [LM Studio][lmstudio] | yes, less well under 7B | `http://localhost:1234/v1` | optional |
| [llama.cpp][llamacpp] | yes | `http://127.0.0.1:9931/v1` | optional |
| [vLLM][vllm] | yes | port 8000 | optional |

A local model may have to load first: Ollama keeps one [for 5 minutes][ollama-faq],
and llama.cpp answers 503 while loading.

## Claude

- [`POST https://api.anthropic.com/v1/messages`][messages] with `anthropic-version`,
  now `2026-10-21`, and the key as `Authorization: Bearer`; `x-api-key` is the
  [older way][claude-overview]. `max_tokens` is required. This version refuses
  [`temperature`][claude-version].
- [`output_config.format`][claude-structured] of type `json_schema` holds the
  answer to a schema. Only `stop_reason: "end_turn"` is a usable answer;
  `refusal` and `max_tokens` [aren't][claude-trouble].
- [Errors][claude-errors]: 401 for the key, 402 for billing, 404, 429, 500 and 529
  when overloaded.
- Its [OpenAI-compatible layer][claude-compat] isn't meant for most production
  use.

## What they do with the text

For the note shown to the admin:

- **OpenAI:** not used for training unless you opt in; abuse logs kept up to
  [30 days][openai-data].
- **Claude:** not used for [training][claude-terms]; deleted within
  [30 days][claude-retention], with exceptions such as flagged content.

## Planted instructions

Both advise short inputs, untrusted text kept out of the instructions and given as
data, no more rights than needed, and a person checking the result
([OpenAI][openai-safety], [Claude][claude-guard]). "Just say it" does all four.

[responses]: https://developers.openai.com/api/docs/guides/migrate-to-responses
[chat]: https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create
[structured]: https://developers.openai.com/api/docs/guides/structured-outputs
[models]: https://developers.openai.com/api/reference/resources/models/methods/list
[openai-data]: https://developers.openai.com/api/docs/guides/your-data
[openai-safety]: https://developers.openai.com/api/docs/guides/safety-best-practices
[ollama]: https://github.com/ollama/ollama/blob/main/docs/api/openai-compatibility.mdx
[ollama-faq]: https://github.com/ollama/ollama/blob/main/docs/faq.mdx
[lmstudio]: https://lmstudio.ai/docs/developer/openai-compat/structured-output
[llamacpp]: https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
[vllm]: https://docs.vllm.ai/en/latest/features/structured_outputs.html
[messages]: https://platform.claude.com/docs/en/api/messages/create
[claude-overview]: https://platform.claude.com/docs/en/api/overview
[claude-version]: https://platform.claude.com/docs/en/api/migration-2026-10-21
[claude-structured]: https://platform.claude.com/docs/en/build-with-claude/structured-outputs
[claude-trouble]: https://platform.claude.com/docs/en/build-with-claude/structured-outputs/troubleshooting
[claude-errors]: https://platform.claude.com/docs/en/api/errors
[claude-compat]: https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk
[claude-terms]: https://www.anthropic.com/legal/commercial-terms
[claude-retention]: https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data
[claude-guard]: https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/mitigate-jailbreaks
