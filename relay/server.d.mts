export function start(options?: { port?: number; data?: string; app?: string; host?: string; mayPost?: (url: URL) => boolean }): Promise<{ port: number; stop: () => void }>
