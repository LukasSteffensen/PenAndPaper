// The AI reader. It READS the manuscript and returns proposed updates for the side sections.
//
// Rule: the AI never writes, rewrites or suggests changes to the book text. This module therefore only
// imports read functions from the project store (a unit test checks this), and its output schema has no
// field for manuscript text. Applying the updates happens in the renderer, which only touches the side
// sections and the chapter summary.
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { net } from 'electron'
import { z } from 'zod'
import { listEntities, openProject, readChapter } from '../project-store'
import type { AiReadResponse, AiReadResult, AiSettings, Character, LoreEntry, Place, PlanSection } from '../../src/shared/types'
import { docToText } from '../../src/renderer/lib/text'
import { AiReadSchema } from './schema'
import { RECENT_SUMMARIES, firstName, firstSentence, mentionChecker, protectUnseenText } from './context'
import { hashText } from '../../src/shared/hash'
import { usageCost, type TokenUsage } from '../../src/shared/pricing'
import { normalizeOllamaContext, pickOllamaContext, smallestFittingContext } from '../../src/shared/ollama'

const SYSTEM_PROMPT = `You are the continuity keeper for a novel in progress. You read one chapter at a time and keep the author's reference notes up to date: characters, lore, places, the outline and chapter summaries.

Hard rules:
- Never write, continue, rewrite or edit the story. Never suggest changes to the author's text, style, plot or pacing. Never give feedback or critique. You only record what the text says.
- Only record facts that the chapter states or clearly shows. Do not invent details or guess beyond the text.
- Write notes in the same language as the manuscript.

How to update:
- You get the current notes as JSON with ids. Notes relevant to this chapter are given in full; "otherCharacters", "otherLore" and "otherPlaces" list the rest by id and name only. Reuse an existing id (from either list) when the chapter is about the same character, lore entry or place, also when a nickname or alias is used. Use id null only for genuinely new ones. If you update an item from the short lists, only fill in fields you learn from this chapter.
- Return only items that this chapter adds to or changes, and set every unchanged field to null.
- For text fields (generalInfo, lore content, place description), return the full updated text: keep what is already there and work in the new facts. Keep it concise and factual.
- location, equipment and currentGoal describe the state at the END of this chapter.
- goalProgress tracks how far a character has come toward their goals across the book so far: keep the earlier progress and add what this chapter changes (steps taken, setbacks, a goal reached, changed or given up).
- goals lists a character's goals one by one. For each goal this chapter clearly moves, return it (reuse its id; id null and a short title for a new goal) with one step: a short sentence of what happened toward it in this chapter, and whether it was progress, a setback or a turn. Set status to reached or given-up only when this chapter settles the goal. Set goals to null when no goal moves.
- Minor characters who are only named in passing don't need an entry.
- beatsHappened lists ids of outline beats that clearly take place in this chapter.`

/** Load the chapter and the current notes from disk. Read-only. */
async function gatherContext(projectPath: string, chapterId: string) {
  const { meta } = await openProject(projectPath)
  const index = meta.chapters.findIndex((c) => c.id === chapterId)
  if (index === -1) throw new Error('Chapter not found')
  const chapter = meta.chapters[index]
  const file = await readChapter(projectPath, chapterId)
  const text = file ? docToText(file.doc) : ''

  const [characters, lore, places, plan] = await Promise.all([
    listEntities(projectPath, 'characters') as Promise<Character[]>,
    listEntities(projectPath, 'lore') as Promise<LoreEntry[]>,
    listEntities(projectPath, 'places') as Promise<Place[]>,
    listEntities(projectPath, 'plan') as Promise<PlanSection[]>
  ])

  // To keep each read small in a long book, only notes relevant to this chapter are sent in full: things the
  // chapter mentions by name, plus characters updated from the previous chapter. Everything else is sent as a
  // short roster (id and name) so the model can still reuse ids instead of creating duplicates.
  const prevId = meta.chapters[index - 1]?.id
  const mentions = mentionChecker(text)
  const activeBefore = (e: { fieldSources: Record<string, { chapterId?: string }> }) =>
    !!prevId && Object.values(e.fieldSources ?? {}).some((s) => s.chapterId === prevId)
  const fullChars = characters.filter((c) => mentions([c.name, ...c.aliases, firstName(c.name)]) || activeBefore(c))
  const fullLore = lore.filter((l) => mentions([l.title, ...l.tags]))
  const fullPlaces = places.filter((p) => mentions([p.name]))

  const notes = {
    characters: fullChars.map((c) => ({
      id: c.id,
      name: c.name,
      aliases: c.aliases,
      role: c.role,
      generalInfo: c.generalInfo,
      equipment: c.equipment,
      location: c.location,
      currentGoal: c.currentGoal,
      goalProgress: c.goalProgress ?? '',
      // Goals with their latest steps only, to keep the read small.
      goals: (c.goals ?? []).map((g) => ({ id: g.id, title: g.title, status: g.status, recentSteps: g.steps.slice(-3).map((s) => s.text) }))
    })),
    otherCharacters: characters.filter((c) => !fullChars.includes(c)).map((c) => ({ id: c.id, name: c.name, aliases: c.aliases })),
    lore: fullLore.map((l) => ({ id: l.id, title: l.title, category: l.category, content: l.content, tags: l.tags })),
    otherLore: lore.filter((l) => !fullLore.includes(l)).map((l) => ({ id: l.id, title: l.title })),
    places: fullPlaces.map((p) => ({ id: p.id, name: p.name, description: p.description })),
    otherPlaces: places.filter((p) => !fullPlaces.includes(p)).map((p) => ({ id: p.id, name: p.name })),
    outline: plan
      .sort((a, b) => a.order - b.order)
      .map((s) => ({
        part: s.title,
        beats: s.beats.filter((b) => b.status === 'planned').map((b) => ({ id: b.id, title: b.title, description: b.description }))
      }))
  }

  // The last RECENT_SUMMARIES chapters are summarised in full, older ones by their first sentence.
  const earlier = meta.chapters
    .slice(0, index)
    .map((c, i) => ({ c, n: i + 1 }))
    .filter(({ c }) => c.summary.trim())
    .map(({ c, n }) => `${n}. ${c.title}: ${n > index - RECENT_SUMMARIES ? c.summary : firstSentence(c.summary)}`)
    .join('\n')

  const user = `Book: ${meta.title}
Language: ${meta.language}

Summaries of earlier chapters:
${earlier || '(none yet)'}

Current notes (JSON):
${JSON.stringify(notes)}

Chapter ${index + 1} of ${meta.chapters.length}: "${chapter.title}"
<chapter>
${text}
</chapter>

Update the notes from this chapter.`

  return {
    text,
    user,
    sentInFull: new Set([...fullChars, ...fullLore, ...fullPlaces].map((e) => e.id)),
    existing: { characters, lore, places }
  }
}

/** Throws away anything that doesn't match the schema, so a model can never smuggle other fields through. */
function validate(raw: unknown): AiReadResult {
  return AiReadSchema.parse(raw)
}

async function readWithClaude(apiKey: string, model: string, user: string): Promise<{ result: AiReadResult; usage: TokenUsage }> {
  const client = new Anthropic({ apiKey })
  try {
    const response = await client.messages.parse({
      model,
      max_tokens: 16000,
      output_config: { effort: 'medium', format: zodOutputFormat(AiReadSchema) },
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: user }]
    })
    if (response.stop_reason === 'refusal') throw new Error('Claude declined to read this chapter.')
    if (response.stop_reason === 'max_tokens') throw new Error('The answer was cut off. Try a shorter chapter.')
    if (!response.parsed_output) throw new Error('Claude returned an answer that could not be read.')
    const u = response.usage
    const usage: TokenUsage = {
      inputTokens: u.input_tokens ?? 0,
      outputTokens: u.output_tokens ?? 0,
      cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
      cacheReadTokens: u.cache_read_input_tokens ?? 0
    }
    return { result: validate(response.parsed_output), usage }
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new Error('Your Claude API key was rejected. Check it in Settings.')
    if (err instanceof Anthropic.RateLimitError) throw new Error('Claude is rate limiting requests. Try again in a minute.')
    if (err instanceof Anthropic.APIConnectionError) throw new Error("Can't reach Claude. Check your internet connection.")
    if (err instanceof Anthropic.APIError) throw new Error(`Claude error ${err.status}: ${err.message}`)
    throw err
  }
}

async function readWithOllama(baseUrl: string, model: string, maxCtx: number, user: string): Promise<AiReadResult> {
  const promptChars = SYSTEM_PROMPT.length + user.length
  const numCtx = pickOllamaContext(promptChars, maxCtx)
  if (numCtx === null) {
    const needed = smallestFittingContext(promptChars)
    throw new Error(
      needed
        ? `This chapter is too long for the largest context size you allow (${Math.round(maxCtx / 1024)}k). ` +
            `Choose ${needed / 1024}k or more in Settings → AI reader.`
        : 'This chapter is too long for a local model. Split it into smaller chapters, or use Claude.'
    )
  }
  let res: Response
  try {
    res = await net.fetch(new URL('/api/chat', baseUrl).toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        format: z.toJSONSchema(AiReadSchema),
        options: { temperature: 0, num_ctx: numCtx },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: user }
        ]
      })
    })
  } catch {
    throw new Error(`Can't reach Ollama at ${baseUrl}. Is it running?`)
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Ollama answered ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`)
  }
  const json = (await res.json()) as { message?: { content?: string } }
  try {
    return validate(JSON.parse(json.message?.content ?? ''))
  } catch {
    throw new Error('The local model returned an answer that could not be read. A larger model may work better.')
  }
}

export async function aiReadChapter(
  projectPath: string,
  chapterId: string,
  settings: AiSettings,
  getClaudeKey: () => Promise<string | null>
): Promise<AiReadResponse & { text: string }> {
  const { text, user, sentInFull, existing } = await gatherContext(projectPath, chapterId)
  const finish = (r: AiReadResult) => protectUnseenText(r, sentInFull, existing)
  if (!text.trim()) throw new Error('This chapter is empty.')
  const textHash = hashText(text)
  if (settings.provider === 'claude') {
    const key = await getClaudeKey()
    if (!key) throw new Error('Add your Claude API key in Settings first.')
    const { result, usage } = await readWithClaude(key, settings.claudeModel, user)
    const costUsd = usageCost(settings.claudeModel, usage)
    return { result: finish(result), textHash, model: settings.claudeModel, usage, costUsd, text }
  }
  if (settings.provider === 'ollama') {
    const maxCtx = normalizeOllamaContext(settings.ollamaContext)
    const result = await readWithOllama(settings.ollamaUrl, settings.ollamaModel, maxCtx, user)
    return { result: finish(result), textHash, model: settings.ollamaModel, text }
  }
  throw new Error('The AI reader is turned off in Settings.')
}
