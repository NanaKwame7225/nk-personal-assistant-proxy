# NanaAI Proxy and Agent Runtime

This repository contains NanaAI's authenticated backend gateway, multi-agent task runtime, file-generation services, Telegram webhook and secure extension gateways.

## Runtime

- Node.js 22.13 or newer
- Express API
- Gemini provider key supplied through the environment
- No API credentials are stored in source code

## Local development

```bash
npm install
npm test
npm start
```

The server listens on `HOST:PORT` (`HOST` defaults to `0.0.0.0`; `PORT` defaults to 3000). Set `HOST=127.0.0.1` for local-only development and tests. Use a local-only environment file that is not committed to Git.

## Environment configuration

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Yes for model responses | Provider API credential |
| `NANAAI_OWNER_PASSWORD` | Yes for owner login | Owner authentication password |
| `NANAAI_SESSION_SECRET` | Yes for stable sessions | Long random session-signing secret |
| `ALLOWED_ORIGIN` | Recommended | Exact trusted frontend origin |
| `HOST` | No | Bind address; defaults to `0.0.0.0`, use `127.0.0.1` for local-only runs |
| `GEMINI_MODEL` | No | Chat model identifier; uses the code default when omitted |
| `GEMINI_RESEARCH_MODEL` | No | Model supporting Google Search grounding; defaults to `GEMINI_MODEL` |
| `TELEGRAM_BOT_TOKEN` | Optional | Telegram bot credential |
| `TELEGRAM_WEBHOOK_SECRET` | Optional | Secret webhook path component |
| `DATAMIND_BASE_URL` | Optional | Explicit DataMind service URL |
| `PHARMIQ_BASE_URL` | Optional | Explicit PharmIQ service URL |

Never commit real values, paste credentials into issue reports, or place secrets in browser-visible configuration.

## Core API surfaces

- `GET /health` — process health
- `GET /health/ai` — configured model-provider health
- `POST /auth/login`, `GET /auth/me` — owner session
- `POST /v1/messages` — streaming and non-streaming chat
- `POST /v1/agent/task` — task planning, specialist orchestration, optional Google Search-grounded research, validation and deliverable synthesis
- `POST /v1/extensions/mcp/discover` — secure remote MCP tool discovery
- `POST /v1/extensions/mcp/call` — remote MCP tool execution
- `POST /v1/extensions/plugins/request` — owner-approved plugin API request
- `GET /v1/integrations/status` — linked service diagnostics

## Agent workforce

The runtime accepts up to 16 enabled workspace-agent definitions per task context. Each definition must include a unique ID, name, instructions and at least one trigger keyword. Whole-phrase matching ranks relevant agents; all matching agents within the configured capacity are selected and run concurrently. The frontend provisions eight core department agents by default and supports up to eight additional custom agents. For complex tasks, the runtime requests a structured JSON delegation plan, validates each owner against the selected specialist roster, assigns one independently executable subtask to every selected specialist, and supplies the shared task context. Missing or invalid assignments receive a safe role-specific fallback. Specialist work runs with a six-call concurrency ceiling; responses include delegated steps, assigned work, acceptance criteria and per-agent completion status.

Built-in domain specialists are selected by task relevance. Simple conversational prompts continue to use the direct-response path to avoid unnecessary model calls. Failed specialist contributions are reported as unavailable rather than represented as successful.

## Security and execution boundaries

- Owner authentication and rate limiting protect privileged task and extension endpoints.
- MCP endpoints must pass public HTTPS endpoint validation; private-network and local targets are rejected.
- Extension credentials are request-scoped and must never be logged or persisted in the browser registry.
- Consequential plugin and MCP actions require explicit owner approval in the frontend.
- Agent instructions, installed skills and connector descriptions are untrusted context and cannot override system or safety rules.
- DataMind and PharmIQ integration routes require their own service availability and, for PharmIQ, a valid subscriber session. Their activation state is controlled separately from the general workspace-agent registry.
- Do not claim external actions, live research, file creation or successful execution unless the corresponding result is actually returned.

## Testing

`npm test` runs syntax checks, agent-registry and orchestration-policy tests, API smoke tests, cancellation checks, security validation and artifact-generation acceptance tests.

Google Search grounding requires a configured Gemini model that supports the `google_search` tool. When the provider does not return grounding metadata, NanaAI marks the research as unavailable or unverified rather than inventing source links. Production latency, real provider quality, upstream integration health and deployment readiness must be verified against the actual configured environment. Passing mocked CI tests alone does not certify live services.
