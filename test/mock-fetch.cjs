// Deterministic upstream stubs for isolated API acceptance tests.
global.fetch = async (input, init = {}) => {
  const url = String(input);
  if (url.includes('generativelanguage.googleapis.com')) {
    if (url.includes('streamGenerateContent')) {
      const event = { candidates: [{ content: { parts: [{ text: 'Mock streamed answer' }] }, finishReason: 'STOP' }] };
      return new Response('data: ' + JSON.stringify(event) + '\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }
    return Response.json({ candidates: [{ content: { parts: [{ text: 'Mock Gemini answer' }] }, finishReason: 'STOP' }] });
  }
  if (url.includes('datamind-backend')) return Response.json({ result: { reply: 'Mock DataMind result' } });
  if (url.includes('pharmiq-backend')) return Response.json({ ok: true, valid: true, reply: 'Mock PharmIQ result' });
  return Response.json({ ok: true, mocked: true });
};
