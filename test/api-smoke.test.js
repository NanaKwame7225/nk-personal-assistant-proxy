const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const port = 43100 + Math.floor(Math.random() * 10000);
const base = 'http://127.0.0.1:' + port;
let child;
let output = '';
let token = '';
async function request(route, options = {}) { return fetch(base + route, options); }
async function waitForServer() {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error('NanaAI test server exited early: ' + output);
    try { const response = await request('/health'); if (response.ok) return; } catch (_) {}
    await new Promise(resolve => setTimeout(resolve, 125));
  }
  throw new Error('NanaAI test server did not become ready: ' + output);
}
const auth = () => ({ Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' });

before(async () => {
  child = spawn(process.execPath, ['--require', path.join(root, 'test/mock-fetch.cjs'), 'server.js'], {
    cwd: root,
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), GEMINI_API_KEY: 'nanaai-test-key',
      NANAAI_OWNER_PASSWORD: 'nanaai-test-password',
      NANAAI_SESSION_SECRET: 'nanaai-test-session-secret-that-is-long-enough',
      ALLOWED_ORIGIN: 'http://localhost' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', chunk => { output += chunk.toString(); });
  child.stderr.on('data', chunk => { output += chunk.toString(); });
  await waitForServer();
});
after(async () => {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
  }
});

test('health endpoint reports readiness and artifact self-test', async () => {
  let data;
  for (let i = 0; i < 80; i++) {
    const response = await request('/health'); data = await response.json();
    if (data.artifactGeneration?.status !== 'pending') break;
    await new Promise(resolve => setTimeout(resolve, 125));
  }
  assert.equal(data.ok, true);
  assert.equal(data.provider, 'gemini');
  assert.equal(data.artifactGeneration.status, 'passed', JSON.stringify(data.artifactGeneration));
  for (const format of ['docx', 'xlsx', 'pdf', 'pptx', 'csv']) assert.equal(data.artifactGeneration.formats[format].ok, true, format + ' self-test failed');
});

test('owner authentication rejects anonymous requests and accepts a valid session', async () => {
  const denied = await request('/auth/me'); assert.equal(denied.status, 401);
  const login = await request('/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'nanaai-test-password' }) });
  assert.equal(login.status, 200); const data = await login.json(); assert.ok(data.token); token = data.token;
  const accepted = await request('/auth/me', { headers: auth() }); assert.equal(accepted.status, 200); assert.equal((await accepted.json()).owner, true);
});

test('AI health check reaches the mocked model', async () => {
  const response = await request('/health/ai'); assert.equal(response.status, 200);
  const data = await response.json(); assert.equal(data.ok, true); assert.ok(data.latencyMs >= 0);
});

test('non-streaming chat reaches the model and returns assistant content', async () => {
  const response = await request('/v1/messages', { method: 'POST', headers: auth(), body: JSON.stringify({ messages: [{ role: 'user', content: 'Hello NanaAI' }], max_tokens: 200 }) });
  assert.equal(response.status, 200); const data = await response.json(); assert.match(data.content[0].text, /Mock Gemini answer/);
});

test('streaming chat emits content and a terminal event', async () => {
  const response = await request('/v1/messages', { method: 'POST', headers: auth(), body: JSON.stringify({ stream: true, messages: [{ role: 'user', content: 'Stream a reply' }] }) });
  assert.equal(response.status, 200); assert.match(response.headers.get('content-type'), /text\/event-stream/);
  const body = await response.text(); assert.match(body, /Mock streamed answer/); assert.match(body, /\[DONE\]/);
});

test('simple agent task uses the direct-response path', async () => {
  const response = await request('/v1/agent/task', { method: 'POST', headers: auth(), body: JSON.stringify({ task: 'What is 2 plus 2?' }) });
  assert.equal(response.status, 200); const data = await response.json();
  assert.match(data.plan, /Direct response selected/); assert.equal(data.specialists.length, 0); assert.match(data.final, /Mock Gemini answer/);
});

test('document task orchestrates and returns a valid Excel artifact', async () => {
  const response = await request('/v1/agent/task', { method: 'POST', headers: auth(), body: JSON.stringify({ task: 'Create an Excel spreadsheet showing a simple project status table.' }) });
  assert.equal(response.status, 200); const data = await response.json();
  assert.ok(data.plan); assert.ok(data.validation); assert.ok(data.specialists.length >= 3);
  assert.ok(data.specialists.some(item => String(item.report).includes('SPECIALIST UNAVAILABLE')), 'workflow should preserve an explicit unavailable-specialist report');
  assert.match(data.final, /Mock Gemini answer/);
  assert.equal(data.artifact.format, 'xlsx');
  const bytes = Buffer.from(data.artifact.base64, 'base64');
  assert.equal(bytes.subarray(0, 2).toString(), 'PK'); assert.ok(bytes.length > 100);
  assert.match(output, /\[MOCK_SPECIALIST_MAX_CONCURRENCY\]=3/, 'Base specialists should overlap instead of running sequentially');
});

test('configured workspace agent is selected and returned by the task orchestrator', async () => {
  const response = await request('/v1/agent/task', {
    method: 'POST',
    headers: auth(),
    body: JSON.stringify({
      task: 'Please review payroll records and prepare an exception report.',
      context: {
        workspaceAgents: [{
          id: 'payroll-manager',
          name: 'Payroll Manager',
          instructions: 'Reconcile payroll totals and identify missing or unusual entries.',
          keywords: ['payroll'],
          enabled: true
        }]
      }
    })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.ok(data.specialists.some(item => item.role === 'Workspace Agent: Payroll Manager'));
  assert.ok(data.specialists.length >= 4);
});

test('structured plans delegate a subtask to every selected specialist', async () => {
  const workspaceAgents = Array.from({ length: 8 }, (_, index) => ({
    id: 'delegation-' + index,
    name: 'Department Agent ' + index,
    instructions: 'Contribute focused expertise for company-wide planning.',
    keywords: ['company-wide review', 'enterprise plan'],
    enabled: true
  }));
  const response = await request('/v1/agent/task', {
    method: 'POST',
    headers: auth(),
    body: JSON.stringify({
      task: 'Prepare an enterprise plan and company-wide review for NANA_TEST_STRUCTURED_PLAN.',
      context: { workspaceAgents }
    })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.execution.selectedWorkspaceAgents.length, 8);
  assert.equal(data.execution.delegatedSubtaskCount, data.specialists.length);
  assert.equal(data.planSteps.length, data.specialists.length);
  assert.ok(data.planSteps.some(step => step.id === 'evidence-step'));
  assert.ok(data.specialists.every(item => item.assignedSubtasks.length > 0), 'Every specialist must receive at least one assigned subtask.');
  assert.equal(data.specialists.length, 11);
});

test('research-intent tasks use Google Search grounding and return source references', async () => {
  const response = await request('/v1/agent/task', {
    method: 'POST',
    headers: auth(),
    body: JSON.stringify({ task: 'Research the latest developments in responsible AI and cite authoritative sources.' })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.research.grounded, true);
  assert.equal(data.research.sources.length, 1);
  assert.equal(data.research.sources[0].url, 'https://research.example/source');
  assert.equal(data.execution.researchSourceCount, 1);
});

test('research without grounding sources is never labelled as verified', async () => {
  const response = await request('/v1/agent/task', {
    method: 'POST',
    headers: auth(),
    body: JSON.stringify({ task: 'Research the latest developments in NANA_TEST_NO_GROUNDING.' })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.research.grounded, false);
  assert.equal(data.research.unavailable, false);
  assert.equal(data.research.sources.length, 0);
  assert.equal(data.execution.researchSourceCount, 0);
});

test('all eight enabled department agents contribute to a company-wide orchestrated task', async () => {
  const workspaceAgents = Array.from({ length: 8 }, (_, index) => ({
    id: 'department-' + index,
    name: 'Department Agent ' + index,
    instructions: 'Provide a focused department contribution and identify assumptions.',
    keywords: ['company-wide review', 'enterprise plan'],
    enabled: true
  }));
  const response = await request('/v1/agent/task', {
    method: 'POST',
    headers: auth(),
    body: JSON.stringify({
      task: 'Prepare an enterprise plan and company-wide review.',
      context: { workspaceAgents }
    })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.execution.selectedWorkspaceAgents.length, 8);
  assert.equal(data.specialists.filter(item => item.role.startsWith('Workspace Agent: ')).length, 8);
  assert.deepEqual(data.execution.selectedWorkspaceAgents, workspaceAgents.map(agent => agent.name));
  assert.equal(data.execution.specialistConcurrency, 6);
  assert.equal(data.specialists.filter(item => item.role.startsWith('Workspace Agent: ')).every(item => ['completed', 'unavailable'].includes(item.status)), true);
});

test('orchestration benchmark measures eight-agent selection accuracy, delegation and bounded latency', async () => {
  if (!token) {
    const login = await request('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'nanaai-test-password' })
    });
    assert.equal(login.status, 200);
    token = (await login.json()).token;
  }
  const departmentNames = [
    'Finance & Accounting',
    'HR & People Operations',
    'Operations',
    'Academics & Learning Design',
    'Project Management',
    'Research & Strategy',
    'Risk & Compliance',
    'Customer Experience'
  ];
  const workspaceAgents = departmentNames.map((name, index) => ({
    id: 'benchmark-agent-' + index,
    name,
    instructions: 'Provide one independent, evidence-aware contribution for the enterprise plan.',
    keywords: ['orchestration benchmark', 'enterprise plan'],
    enabled: true
  }));
  const samples = [];
  for (let run = 0; run < 5; run++) {
    const response = await request('/v1/agent/task', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({
        task: 'Run the orchestration benchmark for an enterprise plan.',
        context: { workspaceAgents }
      })
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    const selected = data.execution?.selectedWorkspaceAgents || [];
    const delegated = (data.specialists || []).filter(item => item.role.startsWith('Workspace Agent: '));
    assert.deepEqual(selected, departmentNames);
    assert.equal(delegated.length, 8);
    const missingAssignments = delegated.filter(item => !Array.isArray(item.assignedSubtasks) || item.assignedSubtasks.length === 0);
    assert.equal(missingAssignments.length, 0,
      'Every selected workspace agent must receive an independently executable subtask. Missing: ' + JSON.stringify(missingAssignments));
    const subtaskIds = delegated.flatMap(item => item.assignedSubtasks.map(subtask => subtask.id));
    assert.equal(new Set(subtaskIds).size, subtaskIds.length, 'Delegated subtask IDs must be unique.');
    assert.equal(data.execution.specialistConcurrency, 6);
    assert.equal(data.execution.delegatedSubtaskCount, data.specialists.length);
    assert.ok(data.execution.durationMs >= 0 && data.execution.durationMs < 3000,
      'Mocked orchestration run exceeded the 3-second acceptance budget: ' + data.execution.durationMs + 'ms');
    samples.push(Number(data.execution.durationMs));
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const p50 = sorted[Math.floor((sorted.length - 1) * 0.50)];
  const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1];
  assert.match(output, /\[MOCK_SPECIALIST_MAX_CONCURRENCY\]=6/,
    'The measured specialist fan-out must reach, but not exceed, the configured six-call concurrency.');
  console.log('[ORCHESTRATION_BENCHMARK] ' + JSON.stringify({
    provider: 'deterministic mock provider',
    runs: samples.length,
    selectedAgentsPerRun: 8,
    assignmentCoverage: '40/40',
    uniqueSubtaskIds: true,
    maxSpecialistConcurrency: 6,
    p50Ms: p50,
    p95Ms: p95
  }));
});

test('DataMind connector route returns its upstream result', async () => {
  const response = await request('/v1/integrations/datamind/chat', { method: 'POST', headers: auth(), body: JSON.stringify({ message: 'Summarise this dataset', data: [{ value: 4 }] }) });
  assert.equal(response.status, 200); const data = await response.json();
  assert.equal(data.integration, 'datamind'); assert.equal(data.result.reply, 'Mock DataMind result');
});

test('PharmIQ subscriber link and chat use the supplied subscriber token', async () => {
  const linked = await request('/v1/integrations/pharmiq/link', { method: 'POST', headers: auth(), body: JSON.stringify({ token: 'mock-subscriber-token' }) });
  assert.equal(linked.status, 200); assert.equal((await linked.json()).ok, true);
  const chat = await request('/v1/integrations/pharmiq/chat', { method: 'POST', headers: { ...auth(), 'X-PharmIQ-Token': 'mock-subscriber-token' }, body: JSON.stringify({ message: 'Explain a medicine interaction' }) });
  assert.equal(chat.status, 200); const data = await chat.json();
  assert.equal(data.integration, 'pharmiq'); assert.equal(data.result.reply, 'Mock PharmIQ result');
});

test('MCP gateway rejects local endpoints before connecting', async () => {
  const response = await request('/v1/extensions/mcp/discover', { method: 'POST', headers: auth(), body: JSON.stringify({ url: 'http://127.0.0.1:8080/mcp' }) });
  assert.equal(response.status, 400); const data = await response.json();
  assert.match(data.error.message, /HTTPS|local|IP-literal/i);
});


test('security headers are present and untrusted browser origins are not granted CORS access', async () => {
  const response = await request('/health', { headers: { Origin: 'https://untrusted.example' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('agent task endpoint validates missing and oversized task input before model work', async () => {
  const missing = await request('/v1/agent/task', { method: 'POST', headers: auth(), body: JSON.stringify({ task: '   ' }) });
  assert.equal(missing.status, 400);
  assert.match((await missing.json()).error.message, /task is required/i);
  const oversized = await request('/v1/agent/task', { method: 'POST', headers: auth(), body: JSON.stringify({ task: 'x'.repeat(12001) }) });
  assert.equal(oversized.status, 413);
  assert.match((await oversized.json()).error.message, /12,000 characters/i);
});

test('agent task endpoint remains protected even when task input is valid', async () => {
  const response = await request('/v1/agent/task', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ task: 'Prepare a professional project plan.' }) });
  assert.equal(response.status, 401);
});

test('MCP gateway rejects credential-bearing and non-standard endpoint URLs before DNS or network access', async () => {
  const invalidUrls = [
    'https://user:password@example.com/mcp',
    'https://example.com/mcp?api_key=should-not-be-here',
    'https://example.com:8443/mcp',
    'https://example.com/mcp#fragment',
    'https://127.0.0.1/mcp',
    'https://localhost/mcp'
  ];
  for (const url of invalidUrls) {
    const response = await request('/v1/extensions/mcp/discover', { method: 'POST', headers: auth(), body: JSON.stringify({ url }) });
    assert.equal(response.status, 400, 'Expected endpoint rejection for ' + url);
  }
});


test('concurrent direct chat requests complete within the mocked-provider smoke budget', async () => {
  const started = Date.now();
  const responses = await Promise.all(Array.from({ length: 6 }, (_, index) =>
    request('/v1/messages', {
      method: 'POST',
      headers: auth(),
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Concurrent smoke request ' + index }], max_tokens: 120 })
    })
  ));
  const elapsedMs = Date.now() - started;
  assert.ok(responses.every(response => response.status === 200), 'All concurrent chat requests should succeed');
  const bodies = await Promise.all(responses.map(response => response.json()));
  assert.ok(bodies.every(body => /Mock Gemini answer/.test(body.content?.[0]?.text || '')));
  assert.ok(elapsedMs < 10000, 'Mocked concurrent requests exceeded the 10-second smoke budget: ' + elapsedMs + 'ms');
});


test('client cancellation aborts the in-flight specialist provider request', async () => {
  const controller = new AbortController();
  const pending = request('/v1/agent/task', {
    method: 'POST',
    headers: auth(),
    body: JSON.stringify({ task: 'Research NANA_TEST_ABORT_ME and prepare a technical risk review.' }),
    signal: controller.signal
  });
  await new Promise(resolve => setTimeout(resolve, 100));
  controller.abort();
  await assert.rejects(pending, error => error && error.name === 'AbortError');
  for (let i = 0; i < 30 && !output.includes('[MOCK_UPSTREAM_ABORT_OBSERVED]'); i++) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.match(output, /\[MOCK_UPSTREAM_ABORT_OBSERVED\]/, 'Server did not propagate client cancellation to the provider request');
});


test('agent orchestration never auto-invokes the paused DataMind or PharmIQ integrations', async () => {
  const response = await request('/v1/agent/task', {
    method: 'POST',
    headers: auth(),
    body: JSON.stringify({ task: 'Prepare a data analytics report about medication usage and prescription trends.' })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.ok(data.execution);
  assert.deepEqual(data.execution.pausedCapabilities.sort(), ['DataMind', 'PharmIQ']);
  assert.equal(data.specialists.some(item => /DataMind|PharmIQ/.test(item.role)), false);
  assert.equal(data.execution.specialistCount, data.specialists.length);
  assert.ok(data.execution.durationMs >= 0);
  assert.equal(data.routing.requiresOrchestration, true);
});
