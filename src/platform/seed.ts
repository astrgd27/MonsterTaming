/**
 * A random seed string. crypto.randomUUID only exists in secure contexts (HTTPS or
 * localhost), so fall back to getRandomValues, then Math.random.
 */
export function newSeed(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) {
    try {
      return c.randomUUID();
    } catch {
      // Not a secure context; fall through.
    }
  }
  if (c?.getRandomValues) return Array.from(c.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join("-");
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
