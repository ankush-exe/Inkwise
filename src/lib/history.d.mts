export type Item = { id: string; title: string; tool: string; date: string; subject: string; body: string };
export type Draft = { version: 1; tool: string; recipient: string; purpose: string; context: string; tone: string; length: string; instructions: string; input: string; desired: string; subject: string; body: string };
export function readDraft(value: unknown): Draft | null;
export function readHistory(value: unknown): Item[];
export function filterHistory(items: Item[], query: string): Item[];
