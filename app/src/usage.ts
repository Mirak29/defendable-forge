import { list, type ModelPricing, type Usage } from '@forge/llm'

// Cache only the public model catalogue, never an answer or account identifier.
let catalogue: { expires: number; prices: Map<string, ModelPricing> } | undefined

async function price(model: string) {
  if (catalogue && catalogue.expires > Date.now()) return catalogue.prices.get(model)
  const prices = new Map<string, ModelPricing>()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const result = await Promise.race([list(), new Promise<undefined>(resolve => {
      timer = setTimeout(() => resolve(undefined), 600)
    })])
    for (const entry of result?.models ?? []) prices.set(entry.model, entry.pricing)
  } catch {
    // A price lookup should never prevent a reflection.
  } finally { clearTimeout(timer) }
  catalogue = {prices, expires:Date.now() + (prices.size ? 3_600_000 : 60_000)}
  return prices.get(model)
}

export function usageEvent(model: string, usage?: Usage, rate?: ModelPricing) {
  const input = usage?.input_tokens ?? null
  const output = usage?.output_tokens ?? null
  const credits = rate && input !== null && output !== null
    ? (input * rate.inputCreditsPerMillionTokens + output * rate.outputCreditsPerMillionTokens) / 1_000_000
    : null
  return {model, input, output, credits}
}

export async function meter(model: string, usage?: Usage) {
  console.info('defendable.usage', JSON.stringify(usageEvent(model, usage, usage ? await price(model) : undefined)))
}
