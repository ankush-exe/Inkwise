export const systemInstruction: string;
export const promptTemplates: Readonly<Record<'generate' | 'improve' | 'reply' | 'summarize' | 'subjects', string>>;
export function buildPrompt(task: keyof typeof promptTemplates, input: Record<string, string>): string;
