import { load } from './local'

/**
 * Whether this is a trial: a copy of everything, in a database of its own, where an import can be looked at and
 * lived with for a while. Nothing in it reaches the person's own data or another device until they say so.
 */
export const trying = load<string>('space', '') === 'trial'
