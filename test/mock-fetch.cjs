// Deterministic upstream stubs for isolated API acceptance tests.
let activeSpecialists = 0;
let maxSpecialistConcurrency = 0;
global.fetch = async (input, init = {}) => {
  const url = String(input);
  if (url.includes('generativelanguage.googleapis.com')) {
    const requestBody = String(init.body || '');
    if (requestBody.includes('NANA_TEST_STRUCTURED_PLAN') && requestBody.includes('Create a structured execution plan as valid JSON only')) {
      return Response.json({
        candidates: [{
          content: { parts: [{ text: JSON.stringify({
            summary: 'Structured delegation plan accepted.',
            steps: [{ id: 'evidence-step', title: 'Verify core evidence', ownerRole: 'Research and Evidence Specialist', objective: 'Identify the evidence required and distinguish verified facts from assumptions.', dependencies: [], acceptanceCriteria: 'Evidence gaps and assumptions are listed.' }],
            risks: ['Evidence may be incomplete.'],
            deliverables: ['Evidence summary']
          }) }] }
        }]
      });
    }
    if (requestBody.includes('"google_search"') && requestBody.includes('NANA_TEST_NO_GROUNDING')) {
      return Response.json({ candidates: [{ content: { parts: [{ text: 'Research response without source metadata.' }] } }] });
    }
    if (requestBody.includes('"google_search"')) {
      return Response.json({
        candidates: [{
          content: { parts: [{ text: 'Grounded mock research summary with source reference [1].' }] },
          groundingMetadata: { groundingChunks: [{ web: { uri: 'https://research.example/source', title: 'Mock authoritative research source' } }] }
        }]
      });
    }
    if (requestBody.includes('NANA_TEST_ABORT_ME') && requestBody.includes('ROLE: Research and Evidence Specialist')) {
      return new Promise((resolve, reject) => {
        const signal = init.signal;
        const abort = () => {
          console.log('[MOCK_UPSTREAM_ABORT_OBSERVED]');
          reject(new DOMException('Mock upstream request aborted', 'AbortError'));
        };
        if (signal?.aborted) abort();
        else signal?.addEventListener('abort', abort, { once: true });
      });
    }
    if (requestBody.includes('ROLE: ') || requestBody.includes('WORKSPACE AGENT: ')) {
      activeSpecialists += 1;
      maxSpecialistConcurrency = Math.max(maxSpecialistConcurrency, activeSpecialists);
      await new Promise(resolve => setTimeout(resolve, 80));
      activeSpecialists -= 1;
      console.log('[MOCK_SPECIALIST_MAX_CONCURRENCY]=' + maxSpecialistConcurrency);
      if (requestBody.includes('ROLE: Risk and Quality Specialist')) {
        return Response.json({ error: { message: 'Mock specialist outage' } }, { status: 503 });
      }
    }
    if (url.includes('streamGenerateContent')) {
      const event = { candidates: [{ content: { parts: [{ text: 'Mock streamed answer' }] }, finishReason: 'STOP' }] };
      return new Response('data: ' + JSON.stringify(event) + '\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    return Response.json({ candidates: [{ content: { parts: [{ text: 'Mock Gemini answer' }] }, finishReason: 'STOP' }] });
  }
  if (url.includes('/api/auth/validate')) return Response.json({ valid: true, name: 'Test Subscriber', plan: 'test' });
  if (url.includes('/api/ai/chat')) return Response.json({ reply: 'Mock PharmIQ result' });
  if (url.includes('datamind-backend')) return Response.json({ reply: 'Mock DataMind result' });
  if (url.includes('pharmiq-backend')) return Response.json({ ok: true });
  return Response.json({ ok: true, mocked: true });
};
