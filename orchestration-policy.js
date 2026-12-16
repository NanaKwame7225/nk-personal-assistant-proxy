'use strict';

const COMPLEX_TASK = /\\b(research|analyse|analyze|compare|evaluate|audit|strategy|strategic|roadmap|plan|design|architect|implement|build|debug|troubleshoot|forecast|dataset|spreadsheet|dashboard|kpi|metrics|legal|regulatory|compliance|security|migration|integration|workflow|project|proposal|report|business case|market|financial model|risk assessment|root cause|quality review)\\b/i;

function classifyTask(input = {}) {
  const task = String(input.task || '').trim();
  const reasons = [];
  if (task.length > 420) reasons.push('long-form');
  if (COMPLEX_TASK.test(task)) reasons.push('complex-intent');
  if (input.hasData) reasons.push('structured-data');
  if (input.hasSkills) reasons.push('installed-skills');
  const agentCount = Math.max(0, Math.min(8, Number(input.workspaceAgentCount) || 0));
  if (agentCount) reasons.push('workspace-agent-match');
  return {
    intent: reasons.length ? 'orchestrated-task' : 'direct-response',
    requiresOrchestration: reasons.length > 0,
    reasons,
    workspaceAgentCount: agentCount
  };
}

module.exports = { classifyTask };
