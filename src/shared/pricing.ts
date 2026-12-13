// Claude prices in USD per million tokens [input, output]. Cache writes cost 1.25x input, cache reads 0.1x.
export const CLAUDE_PRICES: Record<string, [number, number]> = {
  'claude-opus-5-5': [4, 20],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5]
}

export const priceFor = (model: string): [number, number] => CLAUDE_PRICES[model] ?? CLAUDE_PRICES['claude-opus-5-5']

export interface TokenUsage {
  inputTokens: number
  outputTokens: number
  cacheWriteTokens: number
  cacheReadTokens: number
}

/** What a request actually cost, from the token counts Claude reports. */
export function usageCost(model: string, u: TokenUsage): number {
  const [inPrice, outPrice] = priceFor(model)
  return (
    (u.inputTokens * inPrice +
      u.cacheWriteTokens * inPrice * 1.25 +
      u.cacheReadTokens * inPrice * 0.1 +
      u.outputTokens * outPrice) /
    1_000_000
  )
}

/** "$0.03", "under $0.01", "$1.20". */
export function formatUsd(usd: number): string {
  if (usd < 0.01) return 'under $0.01'
  return `$${usd.toFixed(2)}`
}
