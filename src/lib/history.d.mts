export type Item = { id: string; title: string; tool: string; date: string; subject: string; body: string };
export function readHistory(value: unknown): Item[];
export function filterHistory(items: Item[], query: string): Item[];
