'use strict';

const MAX_WORKSPACE_AGENTS = 8;
const MAX_SELECTED_WORKSPACE_AGENTS = 4;
const MAX_INSTRUCTIONS = 4000;

function normalizeWorkspaceAgents(input) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const normalized = [];
  for (const raw of input.slice(0, MAX_WORKSPACE_AGENTS * 2)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.enabled === false) continue;
    const name = String(raw.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    const instructions = String(raw.instructions || raw.description || '').trim().slice(0, MAX_INSTRUCTIONS);
    const keywords = Array.isArray(raw.keywords)
      ? [...new Set(raw.keywords.map(value => String(value || '').trim().toLowerCase()).filter(value => value.length >= 2 && value.length <= 60))].slice(0, 20)
      : [];
    const id = String(raw.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-')).trim().slice(0, 80);
    if (!name || !instructions || !keywords.length || !/^[a-z0-9][a-z0-9._-]*$/i.test(id) || seen.has(id)) continue;
    seen.add(id);
    normalized.push({ id, name, instructions, keywords });
    if (normalized.length >= MAX_WORKSPACE_AGENTS) break;
  }
  return normalized;
}

function selectWorkspaceAgents(task, agents) {
  const text = String(task || '').toLowerCase();
  if (!text) return [];
  return (Array.isArray(agents) ? agents : [])
    .filter(agent => agent && Array.isArray(agent.keywords) && agent.keywords.some(keyword => {
      const term = String(keyword || '').toLowerCase();
      return term && text.includes(term);
    }))
    .slice(0, MAX_SELECTED_WORKSPACE_AGENTS);
}

module.exports = { normalizeWorkspaceAgents, selectWorkspaceAgents };
