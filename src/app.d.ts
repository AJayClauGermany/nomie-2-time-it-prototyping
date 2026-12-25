/// <reference types="svelte" />
/// <reference types="vite/client" />
import 'svelte/elements'

declare module 'svelte/elements' {
  export interface HTMLInputAttributes {
    /** Safari draws a real switch for this. Everyone else keeps the checkbox. */
    switch?: boolean
  }
}
