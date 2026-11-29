export function isPublicWebhookAddress(address: string): boolean;
export function createWebhookSignature(payload: string, secret: string): string;
export function verifyWebhookSignature(payload: string, signature: string, secret: string): boolean;
