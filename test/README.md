# NanaAI API acceptance tests

Run `npm install` followed by `npm test` using Node.js 22 or later.

The suite starts a child copy of the Express API with dummy owner credentials and a preload that stubs Gemini, DataMind, and PharmIQ HTTP requests. It does not contact production services, use real subscriber credentials, or require a Render deployment.

Coverage includes startup health and artifact self-tests, owner authentication, AI health, standard and streaming chat, direct task routing, multi-specialist task execution, XLSX artifact bytes, DataMind and PharmIQ proxy routes, and rejection of local MCP endpoints.

These are deterministic API contract tests. They do not replace browser UI testing or live upstream integration tests.