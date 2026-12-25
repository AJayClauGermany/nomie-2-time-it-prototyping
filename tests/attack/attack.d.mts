export function evil(): Promise<{ hits: string[]; url: string; stun: string; stop: () => void }>
export function code(kind: 'logic' | 'view', evil: { url: string; stun: string }): string
