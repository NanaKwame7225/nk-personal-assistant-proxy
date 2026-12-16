'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyTask } = require('../orchestration-policy');

test('routes simple conversational prompts through the direct path', () => {
  const result = classifyTask({ task: 'What is 2 plus 2?' });
  assert.equal(result.intent, 'direct-response');
  assert.equal(result.requiresOrchestration, false);
  assert.deepEqual(result.reasons, []);
});

test('routes complex work, structured data, skills and matching agents to orchestration', () => {
  for (const input of [
    { task: 'Research the Ghanaian market and prepare a report.' },
    { task: 'Summarise this file', hasData: true },
    { task: 'Draft a short reply', hasSkills: true },
    { task: 'Please prepare an executive update', workspaceAgentCount: 1 }
  ]) assert.equal(classifyTask(input).requiresOrchestration, true);
});

test('returns bounded routing metadata with stable reason labels', () => {
  const result = classifyTask({ task: 'Build a KPI dashboard', hasData: true, hasSkills: true, workspaceAgentCount: 50 });
  assert.equal(result.intent, 'orchestrated-task');
  assert.deepEqual(result.reasons, ['complex-intent', 'structured-data', 'installed-skills', 'workspace-agent-match']);
  assert.equal(result.workspaceAgentCount, 16);
});


test('preserves the full supported active workspace agent count', () => {
  const result = classifyTask({ task: 'Prepare an executive update', workspaceAgentCount: 16 });
  assert.equal(result.workspaceAgentCount, 16);
  assert.equal(result.reasons.includes('workspace-agent-match'), true);
});
