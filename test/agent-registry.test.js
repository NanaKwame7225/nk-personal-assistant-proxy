'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeWorkspaceAgents, selectWorkspaceAgents } = require('../agent-registry');

test('normalizes valid workspace agent definitions and rejects unsafe or incomplete entries', () => {
  const agents = normalizeWorkspaceAgents([
    { id: 'finance', name: 'Finance Lead', instructions: 'Review budgets and financial models.', keywords: ['budget', 'forecast'] },
    { id: 'bad name', name: 'Invalid ID', instructions: 'Nope', keywords: ['invalid'] },
    { id: 'missing-keywords', name: 'No trigger', instructions: 'No automatic trigger', keywords: [] },
    { id: 'disabled', name: 'Disabled', instructions: 'Do not use', keywords: ['never'], enabled: false },
    { id: 'finance', name: 'Duplicate', instructions: 'Duplicate id', keywords: ['budget'] }
  ]);
  assert.equal(agents.length, 1);
  assert.equal(agents[0].id, 'finance');
  assert.deepEqual(agents[0].keywords, ['budget', 'forecast']);
});

test('selects only agents whose configured keywords match the task', () => {
  const agents = normalizeWorkspaceAgents([
    { name: 'Finance Lead', instructions: 'Check financial assumptions.', keywords: ['budget', 'forecast'] },
    { name: 'Academic Lead', instructions: 'Review learning design.', keywords: ['curriculum', 'lesson plan'] }
  ]);
  assert.deepEqual(selectWorkspaceAgents('Prepare a budget and forecast.', agents).map(a => a.name), ['Finance Lead']);
  assert.deepEqual(selectWorkspaceAgents('Write a curriculum and lesson plan.', agents).map(a => a.name), ['Academic Lead']);
  assert.deepEqual(selectWorkspaceAgents('Tell me a joke.', agents), []);
});

test('uses whole phrase boundaries so short keywords do not match inside other words', () => {
  const agents = normalizeWorkspaceAgents([
    { name: 'HR Operations', instructions: 'Support people operations.', keywords: ['hr'] },
    { name: 'Engineering', instructions: 'Build software.', keywords: ['engineering'] }
  ]);
  assert.deepEqual(selectWorkspaceAgents('Please review three engineering options.', agents).map(a => a.name), ['Engineering']);
  assert.deepEqual(selectWorkspaceAgents('Prepare the HR staffing report.', agents).map(a => a.name), ['HR Operations']);
});

test('ranks more relevant agents first using specific and repeated keyword matches', () => {
  const agents = normalizeWorkspaceAgents([
    { name: 'General Finance', instructions: 'Review budgets.', keywords: ['budget'] },
    { name: 'Cashflow Specialist', instructions: 'Review cash flow forecasts.', keywords: ['cash flow forecast'] },
    { name: 'Forecast Specialist', instructions: 'Review forecasts.', keywords: ['forecast'] }
  ]);
  const selected = selectWorkspaceAgents('Build a cash-flow forecast and budget forecast.', agents);
  assert.deepEqual(selected.map(a => a.name), ['Cashflow Specialist', 'Forecast Specialist', 'General Finance']);
});

test('caps configured and selected workspace agents', () => {
  const definitions = Array.from({ length: 20 }, (_, i) => ({
    id: 'agent-' + i, name: 'Agent ' + i, instructions: 'Handle domain ' + i, keywords: ['domain' + i]
  }));
  const normalized = normalizeWorkspaceAgents(definitions);
  assert.equal(normalized.length, 16);
  const selected = selectWorkspaceAgents(definitions.map(x => x.keywords[0]).join(' '), normalized);
  assert.equal(selected.length, 16);
});

test('rejects non-array registry input and empty task input', () => {
  assert.deepEqual(normalizeWorkspaceAgents({ name: 'bad' }), []);
  assert.deepEqual(selectWorkspaceAgents('   ', [{ name: 'Agent', keywords: ['task'] }]), []);
});


test('runs every enabled matching department agent instead of silently dropping agents after four', () => {
  const definitions = Array.from({ length: 8 }, (_, i) => ({
    id: 'department-' + i,
    name: 'Department Agent ' + i,
    instructions: 'Contribute specialist expertise for company-wide work.',
    keywords: ['company-wide review', 'enterprise plan']
  }));
  const normalized = normalizeWorkspaceAgents(definitions);
  const selected = selectWorkspaceAgents('Prepare an enterprise plan and company-wide review.', normalized);
  assert.equal(normalized.length, 8);
  assert.equal(selected.length, 8);
  assert.deepEqual(selected.map(agent => agent.id), definitions.map(agent => agent.id));
});
