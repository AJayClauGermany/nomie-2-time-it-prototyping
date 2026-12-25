export function start(options?: { port?: number; data?: string; app?: string; host?: string }): Promise<{ port: number; stop: () => void }>
