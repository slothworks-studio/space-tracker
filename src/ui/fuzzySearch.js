/**
 * Fast, typo-tolerant fuzzy search matcher with subsequence + token + edit-distance scoring.
 * Returns null if no match, or { score, indices } for match highlighting.
 */

function levenshteinBounded(a, b, maxDist = 2) {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  const dp = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) dp[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    let rowMin = dp[0];
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
      if (dp[j] < rowMin) rowMin = dp[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[b.length];
}

export function fuzzyMatchString(query, text) {
  const q = query.trim().toLowerCase();
  if (!q) return { score: 1, indices: [] };
  const t = String(text || '').toLowerCase();
  if (!t) return null;

  // Exact substring match gets top priority
  const exactIdx = t.indexOf(q);
  if (exactIdx !== -1) {
    const indices = [];
    for (let k = 0; k < q.length; k++) indices.push(exactIdx + k);
    const wordStartBonus = exactIdx === 0 || /[\s\-/(]/.test(t[exactIdx - 1]) ? 30 : 0;
    return { score: 120 + wordStartBonus - exactIdx * 0.4, indices };
  }

  // Ordered subsequence match (e.g. "jwst", "prsv", "chg6", "hyb2")
  let qi = 0;
  let score = 0;
  let streak = 0;
  const indices = [];
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      indices.push(ti);
      streak++;
      const boundary = ti === 0 || /[\s\-/(']/.test(t[ti - 1]) ? 16 : 0;
      score += 10 + streak * 4 + boundary;
      qi++;
    } else {
      streak = 0;
    }
  }
  if (qi === q.length) {
    return { score: Math.max(20, score - (t.length - q.length) * 0.15), indices };
  }

  // Typo tolerance on individual tokens (Levenshtein <= 2 for queries >= 4 chars)
  if (q.length >= 4) {
    const tokens = t.split(/[\s\-/(),]+/).filter(Boolean);
    const maxDist = q.length >= 6 ? 2 : 1;
    let bestDist = maxDist + 1;
    for (const tok of tokens) {
      const sub = tok.length > q.length + 2 ? tok.slice(0, q.length + 1) : tok;
      const d = levenshteinBounded(q, sub, maxDist);
      if (d < bestDist) bestDist = d;
    }
    if (bestDist <= maxDist) {
      return { score: 35 - bestDist * 12, indices: [] };
    }
  }

  return null;
}

export function fuzzyScoreObject(query, obj) {
  const q = query.trim();
  if (!q) return { score: 1, nameIndices: [] };

  const fields = [
    { text: obj.name, weight: 1.5, isName: true },
    { text: obj.shortName, weight: 1.35 },
    { text: (obj.agencies || []).join(' '), weight: 1.2 },
    { text: (obj.nations || []).join(' '), weight: 1.15 },
    { text: obj.targetBody, weight: 1.1 },
    { text: obj.category?.replace('_', ' '), weight: 0.95 },
    { text: obj.launch?.vehicle || '', weight: 0.9 },
    { text: obj.launch?.provider || '', weight: 0.85 },
    { text: obj.summary || '', weight: 0.55 },
  ];

  let bestScore = 0;
  let nameIndices = [];

  for (const f of fields) {
    const m = fuzzyMatchString(q, f.text);
    if (m) {
      const weighted = m.score * f.weight;
      if (f.isName) nameIndices = m.indices;
      if (weighted > bestScore) bestScore = weighted;
    }
  }

  if (bestScore <= 0) return null;
  return { score: bestScore, nameIndices };
}

export function highlightMatches(text, indices) {
  if (!indices || indices.length === 0) return escapeHtml(text);
  const set = new Set(indices);
  let out = '';
  let inMark = false;
  for (let i = 0; i < text.length; i++) {
    const ch = escapeHtml(text[i]);
    if (set.has(i) && !inMark) {
      out += '<mark>';
      inMark = true;
    } else if (!set.has(i) && inMark) {
      out += '</mark>';
      inMark = false;
    }
    out += ch;
  }
  if (inMark) out += '</mark>';
  return out;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
