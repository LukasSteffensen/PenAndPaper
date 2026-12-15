import type { TokenUsage } from './pricing'
import type { ImportedFont } from './fonts'
// Types shared between the Electron main process and the renderer.

/** A TipTap / ProseMirror JSON document. */
export interface DocJSON {
  type: string
  attrs?: Record<string, unknown>
  content?: DocJSON[]
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  text?: string
}

export type ChapterStatus = 'idea' | 'draft' | 'revised' | 'final'

export interface ChapterMeta {
  id: string
  title: string
  /** What happens in the chapter. Can be written by you or filled in by the AI reader. */
  summary: string
  summarySource?: FieldSource
  /** Hash of the chapter text as last saved (see shared/hash.ts). */
  textHash?: string
  /** Hash of the chapter text the AI reader last read, so unchanged chapters aren't read again. */
  aiReadHash?: string
  notes: string
  status: ChapterStatus
  wordCount: number
  createdAt: string
  updatedAt: string
}

export type SpellLanguage = 'en-US' | 'en-GB' | 'de-DE' | 'da-DK'

/**
 * The project file (pen-and-paper.json) at the root of a project folder.
 *
 * Folder layout:
 *   pen-and-paper.json   this file
 *   chapters/<id>.json   chapter content (TipTap JSON)
 *   characters/, plan/, lore/, places/   one JSON file per item
 *   maps/world.<ext>   the world map image
 */
export interface ProjectMeta {
  formatVersion: 1
  id: string
  title: string
  author: string
  language: SpellLanguage
  wordTarget: number
  chapters: ChapterMeta[]
  /** Words added to this project's dictionary (names, places, invented words). */
  customWords: string[]
  /** Chapters changed since their last AI read, waiting for the end-of-session read. */
  aiPending?: string[]
  createdAt: string
  updatedAt: string
}

export interface ChapterFile {
  id: string
  doc: DocJSON
}

export type Theme = 'light' | 'dark' | 'sepia'

export interface GrammarSettings {
  enabled: boolean
  /** Base URL of a LanguageTool server, e.g. http://localhost:8081 or https://api.languagetool.org */
  serverUrl: string
}

export type AiProvider = 'off' | 'claude' | 'ollama'

export interface AiSettings {
  provider: AiProvider
  /**
   * 'manual': only when you press "Read with AI".
   * 'session': at the end of a writing session (closing the book, or idle for a while), read the chapters
   * you changed by at least `minChangedWords` words since their last AI read.
   */
  autoMode: 'manual' | 'session'
  minChangedWords: number
  claudeModel: string
  ollamaUrl: string
  ollamaModel: string
  /**
   * Largest Ollama context size in tokens (num_ctx). Each read uses the smallest size the chapter fits in, up to
   * this. Smaller runs faster and fits on smaller GPUs.
   */
  ollamaContext: number
}

/**
 * How the writing page looks. Display only: none of this is stored in the book or changes the text.
 * 'book' shows the chapter on a printed-size page (trim size, margins and font size in print units) with a
 * cut mark wherever a new page would start. 'screen' is the older free layout using `editorFontSize` and
 * `editorWidth`.
 */
export interface PageLayout {
  mode: 'book' | 'screen'
  /** A preset id from PAGE_PRESETS in renderer/lib/pages.ts, or 'custom'. */
  preset: string
  widthMm: number
  heightMm: number
  marginTopMm: number
  marginBottomMm: number
  /** The inner (spine side) margin, shown on the left. */
  marginInsideMm: number
  marginOutsideMm: number
  fontSizePt: number
  /** Line height as a multiple of the font size. */
  lineSpacing: number
  /** 'indent': book style, first line indented and no gap. 'spaced': a blank gap between paragraphs. */
  paragraphs: 'indent' | 'spaced'
  justify: boolean
  /** On-screen zoom in percent. Everything scales together, so the page holds the same text at any zoom. */
  zoom: number
  showPageBreaks: boolean
}

export interface AppSettings {
  ai: AiSettings
  theme: Theme
  /** 'serif' uses Bookerly when it is installed or imported, then other book serifs. 'imported' uses importedFont. */
  editorFont: 'serif' | 'sans' | 'mono' | 'imported'
  /** Family name of an imported font (see `fonts` in PenApi), used when editorFont is 'imported'. */
  importedFont: string
  editorFontSize: number
  editorWidth: number
  page: PageLayout
  spellcheck: boolean
  grammar: GrammarSettings
  recentProjects: { path: string; title: string; openedAt: string }[]
}

export const DEFAULT_SETTINGS: AppSettings = {
  ai: {
    provider: 'off',
    autoMode: 'manual',
    minChangedWords: 200,
    claudeModel: 'claude-opus-5-5',
    ollamaUrl: 'http://localhost:11434',
    ollamaModel: 'llama3.1',
    ollamaContext: 32768
  },
  theme: 'light',
  editorFont: 'serif',
  importedFont: '',
  editorFontSize: 18,
  editorWidth: 720,
  // A US trade paperback (6 × 9 in), the most common size for novels.
  page: {
    mode: 'book',
    preset: 'trade',
    widthMm: 152.4,
    heightMm: 228.6,
    marginTopMm: 20,
    marginBottomMm: 22,
    marginInsideMm: 22,
    marginOutsideMm: 18,
    fontSizePt: 11,
    lineSpacing: 1.35,
    paragraphs: 'indent',
    justify: true,
    zoom: 125,
    showPageBreaks: true
  },
  spellcheck: true,
  grammar: { enabled: false, serverUrl: 'http://localhost:8081' },
  recentProjects: []
}

export interface OpenedProject {
  path: string
  meta: ProjectMeta
}

export interface GrammarMatch {
  offset: number
  length: number
  message: string
  shortMessage: string
  replacements: string[]
  ruleId: string
  issueType: string
}

export interface GrammarResult {
  ok: boolean
  error?: string
  matches: GrammarMatch[]
}

export interface ExportFile {
  defaultName: string
  content: string
  filters: { name: string; extensions: string[] }[]
}

// ---------- World entities (characters, and later lore, plan, places) ----------

/** Who last changed a field, and from which chapter. Lets the AI reader (later) show where info came from. */
export interface FieldSource {
  by: 'user' | 'ai'
  chapterId?: string
  at: string
}

export interface EntityBase {
  id: string
  createdAt: string
  updatedAt: string
  fieldSources: Record<string, FieldSource>
}

export interface Character extends EntityBase {
  name: string
  aliases: string[]
  role: string
  generalInfo: string
  equipment: string[]
  location: string
  currentGoal: string
  /** How far they have come toward their goal: steps taken, setbacks, whether it was reached. */
  goalProgress: string
  /** Goals tracked step by step through the chapters, drawn as a roadmap. Older books have none. */
  goals: CharacterGoal[]
  notes: string
}

export const GOAL_STATUSES = ['active', 'reached', 'given-up'] as const
export type GoalStatus = (typeof GOAL_STATUSES)[number]
export const GOAL_STEP_KINDS = ['progress', 'setback', 'turn'] as const
/** progress moves the character closer, setback further away, turn changes what the goal is about. */
export type GoalStepKind = (typeof GOAL_STEP_KINDS)[number]

/** One thing that happened on the way to a goal. */
export interface GoalStep {
  id: string
  text: string
  kind: GoalStepKind
  /** The chapter where it happens, or null if it isn't tied to one. */
  chapterId: string | null
  /** 'ai' when the AI reader added it from that chapter. A re-read of the chapter replaces only its own steps. */
  by: 'user' | 'ai'
  /** true for a step you plan but haven't written yet: drawn on the road ahead. Missing in older books. */
  planned?: boolean
}

export interface CharacterGoal {
  id: string
  title: string
  status: GoalStatus
  /** Who last set the status. The AI never changes a status you set yourself. */
  statusBy: 'user' | 'ai'
  notes: string
  steps: GoalStep[]
}

export type BeatStatus = 'planned' | 'written' | 'cut'

export interface PlanBeat {
  id: string
  title: string
  description: string
  status: BeatStatus
  /** Chapters where this beat happens (or should happen). */
  chapterIds: string[]
}

/** A part of the outline, e.g. an act. Holds an ordered list of beats. */
export interface PlanSection extends EntityBase {
  title: string
  description: string
  order: number
  beats: PlanBeat[]
}

export const LORE_CATEGORIES = ['Place', 'Faction', 'History', 'Magic', 'Item', 'Creature', 'Culture', 'Other'] as const
export type LoreCategory = (typeof LORE_CATEGORIES)[number]

export interface LoreEntry extends EntityBase {
  title: string
  category: LoreCategory
  content: string
  tags: string[]
}

/** A place on the world map. x and y are 0..1 fractions of the map image, or null if not pinned yet. */
export interface Place extends EntityBase {
  name: string
  description: string
  x: number | null
  y: number | null
}

// ---------- AI reader ----------

/**
 * What the AI reader proposes after reading one chapter. It can only describe the side sections:
 * there is deliberately no field for manuscript text. `null` means "no change".
 */
export interface AiReadResult {
  chapterSummary: string
  characters: {
    id: string | null
    name: string
    aliases: string[] | null
    role: string | null
    generalInfo: string | null
    equipment: string[] | null
    location: string | null
    currentGoal: string | null
    goalProgress: string | null
    goals: AiGoalUpdate[] | null
  }[]
  lore: { id: string | null; title: string; category: LoreCategory; content: string | null; tags: string[] | null }[]
  places: { id: string | null; name: string; description: string | null }[]
  beatsHappened: string[]
}

/** A goal the AI reader saw move in one chapter: at most one new step, and a status if the chapter settles it. */
export interface AiGoalUpdate {
  id: string | null
  title: string
  status: GoalStatus | null
  step: { text: string; kind: GoalStepKind } | null
}

export interface AiReadResponse {
  result: AiReadResult
  /** Hash of the chapter text that was read (see shared/hash.ts). */
  textHash: string
  model: string
  /** Token counts reported by Claude (not available for Ollama). */
  usage?: TokenUsage
  /** What this read cost in USD, from `usage`. */
  costUsd?: number
}

export interface AiChange {
  kind: EntityKind | 'chapter'
  id: string
  label: string
  field: string
  before: unknown
  after: unknown
  /** True if the item was created by this run. */
  created?: boolean
  beforeSource?: FieldSource
}

/** A record of one AI read, so its changes can be reviewed and undone. */
export interface AiRun extends EntityBase {
  chapterId: string
  chapterTitle: string
  provider: AiProvider
  model: string
  changes: AiChange[]
  undone: boolean
  /** What the read cost in USD (Claude only; missing for older runs). */
  costUsd?: number
}

/** Entity kinds, each stored as one JSON file per item in a folder of the same name. */
export interface EntityKinds {
  characters: Character
  plan: PlanSection
  lore: LoreEntry
  places: Place
  'ai-history': AiRun
}
export type EntityKind = keyof EntityKinds

/** The API exposed to the renderer through the preload script (window.api). */
export interface PenApi {
  settings: {
    get(): Promise<AppSettings>
    set(settings: AppSettings): Promise<void>
  }
  project: {
    create(title: string, author: string): Promise<OpenedProject | null>
    openDialog(): Promise<OpenedProject | null>
    open(path: string): Promise<OpenedProject>
    saveMeta(path: string, meta: ProjectMeta): Promise<void>
    reveal(path: string): Promise<void>
  }
  chapter: {
    read(projectPath: string, id: string): Promise<ChapterFile | null>
    write(projectPath: string, file: ChapterFile): Promise<void>
    remove(projectPath: string, id: string): Promise<void>
  }
  entities: {
    list<K extends EntityKind>(projectPath: string, kind: K): Promise<EntityKinds[K][]>
    write<K extends EntityKind>(projectPath: string, kind: K, entity: EntityKinds[K]): Promise<void>
    remove(projectPath: string, kind: EntityKind, id: string): Promise<void>
  }
  ai: {
    hasClaudeKey(): Promise<boolean>
    setClaudeKey(key: string | null): Promise<void>
    /** Reads one chapter (from disk, read-only) and returns proposed updates for the side sections. */
    readChapter(projectPath: string, chapterId: string, settings: AiSettings): Promise<AiReadResponse>
    /** How many words differ between the saved chapter and the text the AI last read (all words if never read). */
    changedWords(projectPath: string, chapterId: string): Promise<number>
  }
  map: {
    /** Lets the user pick an image, copies it into the book's maps/ folder and returns it as a data URL. */
    chooseImage(projectPath: string): Promise<string | null>
    loadImage(projectPath: string): Promise<string | null>
  }
  dictionary: {
    load(lang: SpellLanguage): Promise<{ aff: string; dic: string }>
  }
  fonts: {
    /** Fonts imported for the manuscript, stored in the app's data folder (not in the book). */
    list(): Promise<ImportedFont[]>
    /** Lets the user pick font files and copies them in. Null if cancelled. */
    import(): Promise<ImportedFont[] | null>
    read(file: string): Promise<Uint8Array>
    /** Moves the font to fonts/.trash. */
    remove(file: string): Promise<ImportedFont[]>
  }
  grammar: {
    check(serverUrl: string, text: string, language: string): Promise<GrammarResult>
  }
  exportFile(file: ExportFile): Promise<string | null>
  app: {
    onBeforeClose(handler: () => Promise<void> | void): void
    toggleFullscreen(): Promise<boolean>
  }
}
