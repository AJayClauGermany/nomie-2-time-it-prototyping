addEventListener('message', (e) => {
  if (e.source !== parent) return
  const port = e.ports[0]
  const rules = { createScriptURL: (u) => u }
  const policy = self.trustedTypes ? trustedTypes.createPolicy('time-it', rules) : rules
  const url = URL.createObjectURL(new Blob([e.data], { type: 'text/javascript' }))
  const worker = new Worker(policy.createScriptURL(url))
  worker.onmessage = (m) => port.postMessage(m.data)
  worker.onerror = (m) => port.postMessage({ failed: String(m.message || 'It could not be started.') })
  port.onmessage = (m) => (m.data === 'stop' ? worker.terminate() : worker.postMessage(m.data))
}, { once: true })
