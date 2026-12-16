// Deterministic upstream stubs for isolated API acceptance tests.
global.fetch = async (input, init = {}) => {
  const url = String(input);
  if (url.includes('generativelanguage.googleapis.com')) {
    const requestBody = String(init.body || '');
    if (requestBody.includes('ROLE: Risk and Quality Specialist')) {
      return Response.json({ error: { message: 'Mock specialist outage' } }, { status: 503 });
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
