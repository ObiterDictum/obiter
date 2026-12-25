const resetters = new Set<() => void>()

export function trackSharedStreamReset(reset: () => void): () => void {
  resetters.add(reset)
  return () => {
    resetters.delete(reset)
  }
}

export function resetSharedRunStreams(): void {
  for (const reset of resetters) reset()
}
