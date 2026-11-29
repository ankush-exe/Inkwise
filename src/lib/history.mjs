const MAX_HISTORY_ITEMS = 200;
const DRAFT_LIMITS = Object.freeze({ recipient: 200, purpose: 500, context: 5000, tone: 40, length: 40, instructions: 2000, input: 10000, desired: 3000, subject: 5000, body: 20000 });

export function readDraft(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1) return null;
  const fields = Object.keys(DRAFT_LIMITS);
  if (fields.some((field) => typeof value[field] !== 'string' || value[field].length > DRAFT_LIMITS[field])) return null;
  if (!['Overview', 'Compose', 'Improve', 'Reply', 'Summarize', 'Templates', 'History'].includes(value.tool)) return null;
  if (!['Professional', 'Formal', 'Polite', 'Friendly', 'Concise', 'Assertive'].includes(value.tone)) return null;
  if (!['Short', 'Medium', 'Detailed'].includes(value.length)) return null;
  return Object.fromEntries([...fields, 'tool'].map((field) => [field, value[field]]));
}

export function readHistory(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((entry) =>
    !!entry && typeof entry === 'object' &&
    typeof entry.id === 'string' && entry.id.length > 0 &&
    typeof entry.title === 'string' && typeof entry.tool === 'string' &&
    typeof entry.date === 'string' && !Number.isNaN(Date.parse(entry.date)) &&
    typeof entry.subject === 'string' && typeof entry.body === 'string',
  ).slice(0, MAX_HISTORY_ITEMS).map((item) => ({
    ...item,
    title: item.title.slice(0, 200),
    tool: item.tool.slice(0, 80),
    subject: item.subject.slice(0, 5000),
    body: item.body.slice(0, 20_000),
  })).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

export function filterHistory(items, query) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return items;
  return items.filter((item) => `${item.title} ${item.subject} ${item.body}`.toLowerCase().includes(normalized));
}
