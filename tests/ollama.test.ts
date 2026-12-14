// Tests for the Ollama context size: defaults for old settings, and the "does the chapter fit" check.
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_OLLAMA_CONTEXT,
  OLLAMA_ANSWER_RESERVE,
  fitsOllamaContext,
  normalizeOllamaContext,
  smallestFittingContext
} from '../src/shared/ollama'
import { DEFAULT_SETTINGS } from '../src/shared/types'

describe('Ollama context size', () => {
  it('keeps the old 32k behaviour for settings saved before the option existed', () => {
    expect(DEFAULT_SETTINGS.ai.ollamaContext).toBe(32768)
    expect(normalizeOllamaContext(undefined)).toBe(DEFAULT_OLLAMA_CONTEXT)
    expect(normalizeOllamaContext('16384')).toBe(DEFAULT_OLLAMA_CONTEXT)
    expect(normalizeOllamaContext(Number.NaN)).toBe(DEFAULT_OLLAMA_CONTEXT)
  })
  it('accepts chosen sizes and clamps silly ones', () => {
    expect(normalizeOllamaContext(16384)).toBe(16384)
    expect(normalizeOllamaContext(10)).toBe(2048)
    expect(normalizeOllamaContext(10_000_000)).toBe(131072)
  })
  it('leaves room for the answer', () => {
    const room = (16384 - OLLAMA_ANSWER_RESERVE) * 3
    expect(fitsOllamaContext(room, 16384)).toBe(true)
    expect(fitsOllamaContext(room + 3, 16384)).toBe(false)
  })
  it('names the smallest size a long chapter needs', () => {
    expect(smallestFittingContext(1000)).toBe(8192)
    expect(smallestFittingContext(40_000)).toBe(32768)
    expect(smallestFittingContext(10_000_000)).toBeNull()
  })
})
