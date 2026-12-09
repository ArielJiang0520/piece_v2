// Per-owner registry of in-flight OpenRouter streams (story generation and chat), keyed
// `${userId}:${worldId}`. A user's new action (expand/continue/etc.) aborts their own prior
// run, and POST /generate/stop or a client disconnect aborts the current one.
//
// This is not a concurrency limit: different owners' runs (and speech, and taste distills)
// run side by side.

interface Registered {
  controller: AbortController
}

const owners = new Map<string, Registered>()

// Register a new run, aborting any prior run for the same owner. Call this synchronously when
// the request arrives, before opening the OpenRouter request.
export function registerGeneration(ownerKey: string, controller: AbortController) {
  const prior = owners.get(ownerKey)
  if (prior) {
    console.log('[generation replaced]', new Date().toISOString(), ownerKey)
    prior.controller.abort()
  }
  owners.set(ownerKey, { controller })
}

// Drop a run from the registry once it has finished (only if it's still the latest).
export function clearGeneration(ownerKey: string, controller: AbortController) {
  if (owners.get(ownerKey)?.controller === controller) owners.delete(ownerKey)
}

// Abort the current run for an owner, if any (used by the explicit /stop endpoint).
export function abortGeneration(ownerKey: string): boolean {
  const entry = owners.get(ownerKey)
  if (!entry) return false
  entry.controller.abort()
  return true
}
