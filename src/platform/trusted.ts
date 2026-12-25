/** The only place that turns text into something a browser runs, so there is one thing to read. */
interface Policy {
  createHTML(html: string): string
  createScriptURL(url: string): string
}
const make = (globalThis as { trustedTypes?: { createPolicy(name: string, rules: object): Policy } }).trustedTypes
const policy = make?.createPolicy('time-it', {
  createScriptURL: (url: string) => {
    if (url === './sw.js' || url.startsWith('blob:')) return url
    throw new TypeError('Not a script of this app.')
  },
})
export const scriptUrl = (url: string): string => policy?.createScriptURL(url) ?? url

/** The page around a plugin. Its only contents are ours; the plugin itself is sent there as text. */
const frames = make?.createPolicy('time-it-frame', { createHTML: (html: string) => html })
export const frameHtml = (html: string): string => frames?.createHTML(html) ?? html
