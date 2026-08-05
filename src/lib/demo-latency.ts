// Simulated round-trip delay.
//
// The provider integrations in this build resolve from local fixtures, which
// would otherwise return instantly and skip straight past the loading states
// the interface was designed around. A short pause keeps spinners, skeletons
// and pending buttons visible exactly as they were.
export function simulateLatency(ms = 420): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
