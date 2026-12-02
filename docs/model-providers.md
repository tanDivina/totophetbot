# Model providers

The skeleton talks to a model through the `ModelProvider` interface. `createProviderFromEnv()` picks the provider from environment variables. The tour-onboarding and devpost-writer routes and the skeleton CLI use it. Set variables in `.env.local` or in the host's environment, never in code.

## Choosing a provider

| Variable | Default | Meaning |
|---|---|---|
| `MODEL_PROVIDER` | `anthropic` | `anthropic` or `bedrock`. Unset or blank means `anthropic`. Any other value is an error. |

## Anthropic (default)

| Variable | Default | Meaning |
|---|---|---|
| `ANTHROPIC_API_KEY` | none, required | Your Anthropic API key. If it is missing, `createProviderFromEnv()` throws a `ProviderConfigError` with code `missing-credentials`. |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | Model name, without a date suffix. |
| `ANTHROPIC_EFFORT` | `low` | `low`, `medium` or `high`. Any other value is ignored and `low` is used. |

How the Anthropic provider calls the API:

- It never sends `temperature`, `top_p`, `top_k` or `thinking`. The default model rejects them.
- For `callTool` it sends one strict tool with `tool_choice` set to `auto`, and adds an instruction to the system prompt to answer only by calling that tool. The default model rejects a forced tool choice. If the reply has no tool call, the result is `{ ok: false, reason: "no-tool-call" }`.
- It turns on server-side fallback (`server-side-fallback-2026-07-01`, `fallbacks: "default"`), so a policy decline is retried on a substitute model by the API.
- It reads `stop_reason` before the content. A refusal gives `{ ok: false, reason: "provider-error", detail: "refusal:<category>" }`. The refusal text is never copied.
- `max_tokens` is 16000 unless the request sets `maxTokens`.
- Error results carry a short `detail` such as `rate-limit`, `authentication`, `bad-request`, `connection` or `api-error`. No prompt or answer text goes into an error message or a log.

## Amazon Bedrock

Set `MODEL_PROVIDER=bedrock`. The provider uses Claude through the Converse API with the standard AWS credential chain.

| Variable | Default | Meaning |
|---|---|---|
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` | none | Static or temporary keys. A profile or an instance role also works. |
| `AWS_BEARER_TOKEN_BEDROCK` | none | A Bedrock API key, as an alternative to the keys above. |
| `AWS_REGION`, then `AWS_DEFAULT_REGION` | `us-east-1` | Region for Bedrock. |

The model id is `us.anthropic.claude-sonnet-4-6`. `createProviderFromEnv()` does not check AWS credentials, because the chain has many sources. A bad setup shows up as a provider error on the first call.

## Turn guard

The tour-onboarding and devpost-writer routes limit use with the skeleton's turn guard.

| Variable | Default | Meaning |
|---|---|---|
| `MAX_TURNS` | `40` | Most turns one session may hold. The route counts them from the session it receives. A longer session gets a 429. |
| `RATE_LIMIT_PER_MINUTE` | `20` | Most requests per client IP in each fixed one-minute window. Over the limit gets a 429 with a `Retry-After` header. |

A missing, zero or non-numeric value falls back to the default. The client IP is the first address in `x-forwarded-for`, so it is only reliable behind a proxy you trust. The counters are kept in memory, so each server instance counts for itself. On serverless hosting the rate limit is a brake on abuse, not an exact quota. The session comes from the client, so the turn limit is a courtesy limit and the rate limit is the real guard.
