// Context size (num_ctx) for local Ollama models. The user sets the largest size their PC handles; each read
// uses the smallest offered size the chapter fits in, up to that limit, so short chapters stay fast.
// Ollama silently cuts the start of a prompt that is too long, which would drop the instructions, so a
// chapter that doesn't fit is refused instead.

export const OLLAMA_CONTEXT_OPTIONS = [8192, 16384, 32768, 65536] as const
export const DEFAULT_OLLAMA_CONTEXT = 32768

/** Tokens kept free for the model's answer. */
export const OLLAMA_ANSWER_RESERVE = 4096

/** Turns any stored value into a usable context size (old settings files have none). */
export function normalizeOllamaContext(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_OLLAMA_CONTEXT
  return Math.min(131072, Math.max(2048, Math.round(value)))
}

/** A cautious token estimate: about 3 characters per token, which also covers German and Danish. */
export const estimateTokens = (chars: number) => Math.ceil(chars / 3)

/** Whether a prompt of this many characters, plus room for the answer, fits in the context. */
export function fitsOllamaContext(promptChars: number, numCtx: number): boolean {
  return estimateTokens(promptChars) + OLLAMA_ANSWER_RESERVE <= numCtx
}

/** The smallest offered context the prompt fits in, or null if none is big enough. */
export function smallestFittingContext(promptChars: number): number | null {
  return OLLAMA_CONTEXT_OPTIONS.find((n) => fitsOllamaContext(promptChars, n)) ?? null
}

/**
 * The context to use for one read: the smallest offered size (up to `maxCtx`) the prompt fits in, or `maxCtx`
 * itself if it is not one of the offered sizes. Null if the prompt doesn't fit within `maxCtx`.
 */
export function pickOllamaContext(promptChars: number, maxCtx: number): number | null {
  const candidates = [...OLLAMA_CONTEXT_OPTIONS.filter((n) => n < maxCtx), maxCtx]
  return candidates.find((n) => fitsOllamaContext(promptChars, n)) ?? null
}
