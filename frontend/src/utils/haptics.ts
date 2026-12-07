/** Short vibration to confirm a long-press (no-op where unsupported, e.g. iOS Safari) */
export function hapticTick(): void {
  try {
    navigator.vibrate?.(10);
  } catch {
    // ignore
  }
}
