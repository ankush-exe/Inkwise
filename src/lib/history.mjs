const MAX_HISTORY_ITEMS = 200;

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
