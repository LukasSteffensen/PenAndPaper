// The only shape the AI reader may answer with. It describes side-section updates; there is no way
// to express a change to the manuscript.
import { z } from 'zod'
import { GOAL_STATUSES, GOAL_STEP_KINDS, LORE_CATEGORIES } from '../../src/shared/types'

export const AiReadSchema = z.object({
  chapterSummary: z
    .string()
    .describe('2 to 5 sentences summarising what happens in this chapter, in plain past tense.'),
  characters: z
    .array(
      z.object({
        id: z.string().nullable().describe('id of an existing character, or null for a new character'),
        name: z.string(),
        aliases: z.array(z.string()).nullable().describe('full list of nicknames/titles, or null if unchanged'),
        role: z.string().nullable(),
        generalInfo: z
          .string()
          .nullable()
          .describe('full updated general information (appearance, background, personality, relationships), or null'),
        equipment: z.array(z.string()).nullable().describe('full list of what they carry/wear at the END of this chapter, or null'),
        location: z.string().nullable().describe('where they are at the END of this chapter, or null'),
        currentGoal: z.string().nullable().describe('what they want at the END of this chapter, or null'),
        goalProgress: z
          .string()
          .nullable()
          .describe(
            'full updated account of how far they have come toward their goals so far: steps taken, setbacks, goals reached or given up. null if unchanged'
          ),
        goals: z
          .array(
            z.object({
              id: z.string().nullable().describe('id of an existing goal of this character, or null for a new goal'),
              title: z.string().describe('short name of the goal, e.g. "Find her brother"'),
              status: z
                .enum(GOAL_STATUSES)
                .nullable()
                .describe('reached or given-up if this chapter settles the goal, active if it starts or comes back, else null'),
              step: z
                .object({
                  text: z.string().describe('one short sentence: what happened toward this goal in this chapter'),
                  kind: z.enum(GOAL_STEP_KINDS).describe('progress (closer), setback (further away) or turn (the goal changes)')
                })
                .nullable()
            })
          )
          .nullable()
          .describe('only goals this chapter moves forward or back, or null if none')
      })
    )
    .describe('Only characters that appear or are meaningfully mentioned, and only with fields that changed.'),
  lore: z.array(
    z.object({
      id: z.string().nullable(),
      title: z.string(),
      category: z.enum(LORE_CATEGORIES),
      content: z.string().nullable().describe('full updated entry text, or null if unchanged'),
      tags: z.array(z.string()).nullable()
    })
  ),
  places: z.array(
    z.object({
      id: z.string().nullable(),
      name: z.string(),
      description: z.string().nullable().describe('full updated description, or null if unchanged')
    })
  ),
  beatsHappened: z.array(z.string()).describe('ids of planned beats from the outline that happen in this chapter')
})

export type AiRead = z.infer<typeof AiReadSchema>
