'use strict';

const MAX_WORKSPACE_AGENTS = 16;
const MAX_SELECTED_WORKSPACE_AGENTS = 16;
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

// Match whole normalized phrases, not arbitrary substrings. This prevents
// short triggers (for example "hr") from firing inside unrelated words.
function tokenize(value) {
  return String(value || '').toLowerCase().match(/[a-z0-9]+/g) || [];
}

function phraseMatchCount(taskTokens, keyword) {
  const phraseTokens = tokenize(keyword);
  if (!phraseTokens.length || phraseTokens.length > taskTokens.length) return 0;
  let count = 0;
  for (let start = 0; start <= taskTokens.length - phraseTokens.length; start += 1) {
    if (phraseTokens.every((token, offset) => taskTokens[start + offset] === token)) count += 1;
  }
  return count;
}

function scoreWorkspaceAgent(taskTokens, agent) {
  let score = 0;
  let matchedKeywords = 0;
  for (const keyword of Array.isArray(agent.keywords) ? agent.keywords : []) {
    const matches = phraseMatchCount(taskTokens, keyword);
    if (!matches) continue;
    matchedKeywords += 1;
    // Prefer specific multi-word triggers; repeated mentions add a small,
    // bounded signal without allowing one keyword to dominate routing.
    score += Math.min(3, matches) * (1 + Math.min(3, tokenize(keyword).length - 1));
  }
  return { score, matchedKeywords };
}

function selectWorkspaceAgents(task, agents) {
  const taskTokens = tokenize(task);
  if (!taskTokens.length) return [];
  return (Array.isArray(agents) ? agents : [])
    .map((agent, index) => ({ agent, index, ...scoreWorkspaceAgent(taskTokens, agent || {}) }))
    .filter(item => item.score > 0 && item.matchedKeywords > 0)
    .sort((a, b) => b.score - a.score || b.matchedKeywords - a.matchedKeywords || a.index - b.index)
    .slice(0, MAX_SELECTED_WORKSPACE_AGENTS)
    .map(item => item.agent);
}

module.exports = { normalizeWorkspaceAgents, selectWorkspaceAgents };
