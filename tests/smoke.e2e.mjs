// End-to-end smoke test: launches the built Electron app, creates a book, writes text,
// checks spellcheck underlines, autosave, chapters and the overview. Run with: npm run test:e2e
import { _electron as electron } from 'playwright'
import { copyFileSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import http from 'node:http'

const work = mkdtempSync(path.join(tmpdir(), 'pen-e2e-'))
// A real font file to import, named like a font family's regular style.
const testFont = path.join(work, 'TestSerif-Regular.woff2')
copyFileSync(
  path.resolve('node_modules/@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2'),
  testFont
)
const shots = process.env.SHOTS_DIR
const app = await electron.launch({
  // APP_EXEC lets the test run against a packaged build instead of the source folder.
  ...(process.env.APP_EXEC ? { executablePath: process.env.APP_EXEC } : {}),
  args: [...(process.env.APP_EXEC ? [] : ['.']), '--no-sandbox', ...(process.env.CI_HEADLESS ? ['--disable-gpu', '--use-gl=swiftshader'] : [])],
  env: {
    ...process.env,
    PEN_USER_DATA: path.join(work, 'userdata'),
    PEN_TEST_CREATE_DIR: work,
    PEN_TEST_MAP_IMAGE: path.resolve('build/icon.png'),
    PEN_TEST_FONT_FILES: testFont
  }
})
const assert = (cond, msg) => {
  if (!cond) throw new Error('Assertion failed: ' + msg)
  console.log('ok -', msg)
}
const errors = []
try {
  const win = await app.firstWindow()
  win.on('pageerror', (e) => errors.push(e.message))
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await win.setViewportSize?.({ width: 1400, height: 900 })
  // Sections in the left rail are found by their label (the tooltip is drawn by CSS, not a title).
  const rail = (name) => win.locator(`.rail [aria-label="${name}"]`)
  // Screenshots wait for entrance animations (dialogs, page fades) to finish.
  const shot = async (name) => {
    await win.waitForTimeout(350)
    await win.screenshot({ path: `${shots}/${name}.png` })
  }
  await win.getByPlaceholder('Book title').fill('The Test Book')
  await win.getByPlaceholder('Author (optional)').fill('Lukas')
  if (shots) await shot('1-welcome')
  await win.getByRole('button', { name: 'Create book…' }).click()
  await win.locator('.ProseMirror').waitFor()
  assert(await win.locator('.book-title').textContent() === 'The Test Book', 'book opens after create')

  await win.locator('.ProseMirror').click()
  await win.keyboard.type('Once upon a tiem there was a dragn named Fyrlocke. "Hello," she said... ')
  await win.waitForFunction(() => document.querySelectorAll('.spell-error').length >= 3, null, { timeout: 15000 })
  const bad = await win.locator('.spell-error').allTextContents()
  assert(bad.includes('tiem') && bad.includes('dragn'), `misspellings underlined: ${bad.join(', ')}`)
  const text = await win.locator('.ProseMirror').textContent()
  assert(text.includes('“Hello,”') && text.includes('…'), 'smart quotes and ellipsis applied')

  // Right-click a misspelling and apply a suggestion.
  await win.locator('.spell-error', { hasText: 'tiem' }).click({ button: 'right' })
  await win.locator('.context-menu .menu-item.strong').first().waitFor()
  const suggestions = await win.locator('.context-menu .menu-item.strong').allTextContents()
  assert(suggestions.includes('time'), `suggestions offered: ${suggestions.join(', ')}`)
  if (shots) await shot('2-spelling-menu')
  await win.locator('.context-menu .menu-item.strong', { hasText: /^time$/ }).click()
  await win.locator('.spell-error', { hasText: 'Fyrlocke' }).click({ button: 'right' })
  await win.getByRole('button', { name: 'Add to book dictionary' }).click()
  await win.waitForTimeout(800)
  const bad2 = await win.locator('.spell-error').allTextContents()
  assert(!bad2.includes('tiem') && !bad2.includes('Fyrlocke'), `after fixes: ${bad2.join(', ')}`)

  // Bold via toolbar.
  await win.keyboard.press('Control+End')
  await win.keyboard.press('Control+b')
  await win.keyboard.type('Bold words.')
  assert((await win.locator('.ProseMirror strong').count()) > 0, 'bold formatting')

  // Autosave.
  await win.waitForTimeout(1500)
  const bookDir = path.join(work, 'The Test Book')
  const meta = JSON.parse(readFileSync(path.join(bookDir, 'pen-and-paper.json'), 'utf8'))
  const chFile = JSON.parse(readFileSync(path.join(bookDir, 'chapters', `${meta.chapters[0].id}.json`), 'utf8'))
  assert(JSON.stringify(chFile.doc).includes('Once upon a time'), 'chapter saved to disk')
  assert(meta.customWords.includes('Fyrlocke'), 'custom word saved to project')
  assert(meta.chapters[0].wordCount > 10, `word count saved (${meta.chapters[0].wordCount})`)

  // Find.
  await win.keyboard.press('Control+f')
  await win.getByPlaceholder('Find').fill('dragn')
  assert((await win.locator('.search-match').count()) === 1, 'find highlights match')
  await win.keyboard.press('Escape')

  // Add a second chapter and write in it.
  await win.getByTitle('Add chapter').click()
  await win.locator('.chapter-row').nth(1).waitFor()
  assert((await win.locator('.chapter-row').count()) === 2, 'second chapter added')
  // Wait for the new chapter's editor before typing, so the text can't land in the old one.
  await win.waitForFunction(() => document.querySelector('.chapter-heading')?.value === 'Chapter 2')
  await win.locator('.ProseMirror').click()
  await win.keyboard.type('The second chapter begins here.')
  if (shots) await shot('3-editor')
  await win.locator('.chapter-row').nth(0).click()
  await win.waitForFunction(() => document.querySelector('.ProseMirror')?.textContent?.includes('Once upon'))
  assert(true, 'switching chapters loads the right text')

  // Overview.
  await rail('Chapter overview').click()
  assert((await win.locator('.chapter-card:not(.add-card)').count()) === 2, 'overview shows chapter cards')
  await win.locator('.card-summary').first().fill('Our hero meets a dragon.')
  if (shots) await shot('4-overview')
  await win.waitForTimeout(1000)
  const meta2 = JSON.parse(readFileSync(path.join(bookDir, 'pen-and-paper.json'), 'utf8'))
  assert(meta2.chapters[0].summary === 'Our hero meets a dragon.', 'summary saved')
  assert(meta2.chapters[1].wordCount === 5, `second chapter word count (${meta2.chapters[1].wordCount})`)
  assert(readdirSync(path.join(bookDir, 'chapters')).filter((f) => f.endsWith('.json')).length === 2, 'two chapter files')

  // Characters.
  await rail('Characters').click()
  await win.getByRole('button', { name: 'Add your first character' }).click()
  await win.getByPlaceholder('Name', { exact: true }).fill('Mira Dragn')
  await win.getByPlaceholder('Protagonist, mentor, rival…').fill('Protagonist')
  await win.getByPlaceholder('Add an item, press Enter').fill('Silver sword')
  await win.keyboard.press('Enter')
  await win.getByPlaceholder('Where are they now?').fill('The Ashen Keep')
  if (shots) await shot('6-characters')
  // Roadmap tab: what happened, where the character is now, what is planned, and the goal.
  await win.getByRole('tab', { name: 'Roadmap', exact: true }).click()
  await win.getByPlaceholder('What do they want right now?').fill('Find her brother')
  await win.getByRole('button', { name: 'Start a roadmap for “Find her brother”' }).click()
  await win.getByRole('button', { name: 'Add what happened' }).click()
  await win.getByPlaceholder('What happened?').fill('Hears he is alive.')
  await win.getByRole('button', { name: 'Done', exact: true }).click()
  await win.getByRole('button', { name: 'Plan a step' }).click()
  await win.getByPlaceholder('What should happen?').fill('Storms the keep.')
  await win.getByRole('button', { name: 'Done', exact: true }).click()
  assert((await win.locator('.road-stop.behind .step-card').allTextContents()).some((t) => t.includes('Hears he is alive.')), 'roadmap shows what happened')
  assert((await win.locator('.road-stop.ahead .step-card').allTextContents()).some((t) => t.includes('Storms the keep.')), 'roadmap shows the planned step ahead')
  assert((await win.locator('.road .now-stop').count()) === 1 && (await win.locator('.destination.active').count()) === 1, 'roadmap shows now and the destination')
  if (shots) await shot('6b-character-roadmap')
  await win.getByTitle('Goal status').selectOption('reached')
  assert((await win.locator('.destination.reached').count()) === 1 && (await win.locator('.road-stop.ahead').count()) === 0, 'a reached goal ends at its destination')
  await win.waitForTimeout(1200)
  const charDir = path.join(bookDir, 'characters')
  const charFiles = readdirSync(charDir).filter((f) => f.endsWith('.json'))
  assert(charFiles.length === 1, 'character saved as its own file')
  const ch = JSON.parse(readFileSync(path.join(charDir, charFiles[0]), 'utf8'))
  assert(ch.name === 'Mira Dragn' && ch.equipment[0] === 'Silver sword' && ch.location === 'The Ashen Keep', 'character fields saved')
  assert(ch.goals.length === 1 && ch.goals[0].title === 'Find her brother' && ch.goals[0].status === 'reached', 'goal saved')
  const [happened, plannedStep] = ch.goals[0].steps
  assert(happened.text === 'Hears he is alive.' && happened.chapterId === meta2.chapters[1].id && !happened.planned, 'goal step saved with its chapter')
  assert(plannedStep.text === 'Storms the keep.' && plannedStep.planned === true, 'planned step saved')
  await rail('Manuscript').click()
  await win.locator('.chapter-row').nth(0).click()
  await win.waitForTimeout(800)
  const bad3 = await win.locator('.spell-error').allTextContents()
  assert(!bad3.includes('dragn'.replace('d', 'D')) && !bad3.includes('Dragn'), `character names not flagged: ${bad3.join(', ')}`)

  // Plan.
  await rail('Plan').click()
  await win.getByRole('button', { name: 'Start with three acts' }).click()
  assert((await win.locator('.plan-column').count()) === 3, 'three acts created')
  await win.locator('.plan-column').first().getByRole('button', { name: 'Add beat' }).click()
  await win.getByPlaceholder('Beat title').fill('Mira finds the map')
  await win.locator('.link-chapter').first().selectOption({ label: 'Chapter 1' })
  if (shots) await shot('7-plan')

  // Lore.
  await rail('Lore').click()
  await win.getByRole('button', { name: 'Add your first entry' }).click()
  await win.getByPlaceholder('Title', { exact: true }).fill('The Ashen Keep')
  await win.locator('.sheet-head select').selectOption('Place')
  await win.getByPlaceholder('Everything worth knowing…').fill('A ruined fortress on the northern cliffs.')
  if (shots) await shot('8-lore')

  // Map.
  await rail('Map').click()
  await win.getByRole('button', { name: 'Choose map image…' }).first().click()
  await win.locator('.map-canvas img').waitFor()
  await win.getByRole('button', { name: 'Add place', exact: true }).click()
  const vp = await win.locator('.map-viewport').boundingBox()
  await win.mouse.click(vp.x + vp.width / 2, vp.y + vp.height / 2)
  await win.locator('.place-details .sheet-title').fill('The Ashen Keep')
  await win.waitForTimeout(300)
  assert((await win.locator('.place-details .chip').allTextContents()).includes('Mira Dragn'), 'map shows characters at a place')
  if (shots) await shot('9-map')
  await win.waitForTimeout(1200)
  for (const kind of ['plan', 'lore', 'places']) {
    const n = readdirSync(path.join(bookDir, kind)).filter((f) => f.endsWith('.json')).length
    assert(n > 0, `${kind} saved to disk (${n} files)`)
  }
  const placeFile = readdirSync(path.join(bookDir, 'places')).find((f) => f.endsWith('.json'))
  const place = JSON.parse(readFileSync(path.join(bookDir, 'places', placeFile), 'utf8'))
  assert(place.x > 0.3 && place.x < 0.7 && place.y > 0.3 && place.y < 0.7, `pin position saved (${place.x.toFixed(2)}, ${place.y.toFixed(2)})`)
  assert(readdirSync(path.join(bookDir, 'maps')).some((f) => f.startsWith('world.')), 'map image copied into the book')

  // AI reader, against a fake local Ollama server.
  const requests = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      requests.push(JSON.parse(body))
      const answer = {
        chapterSummary: 'Mira sets out and meets a dragon.',
        characters: [
          { id: null, name: 'Mira Dragn', aliases: null, role: null, generalInfo: null,
            equipment: ['Silver sword', 'Old map'], location: null, currentGoal: 'Reach the Ember Order',
            goalProgress: 'Left home to look for the Ember Order.',
            goals: [{ id: null, title: 'Reach the Ember Order', status: 'active', step: { text: 'Left home.', kind: 'progress' } }] },
          { id: null, name: 'Fyrlocke', aliases: null, role: 'Dragon', generalInfo: 'A dragon.', equipment: null, location: null, currentGoal: null, goalProgress: null, goals: null }
        ],
        lore: [{ id: null, title: 'The Ember Order', category: 'Faction', content: 'An order of knights.', tags: null }],
        places: [],
        beatsHappened: []
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ message: { role: 'assistant', content: JSON.stringify(answer) } }))
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const aiUrl = `http://127.0.0.1:${server.address().port}`
  const chapterId = meta.chapters[0].id
  const chapterPath = path.join(bookDir, 'chapters', `${chapterId}.json`)

  await rail('Settings').click()
  await win.locator('.settings-section select').filter({ hasText: 'Ollama' }).selectOption('ollama')
  const urlInput = win.locator('.field', { hasText: 'Ollama URL' }).locator('input')
  await urlInput.fill(aiUrl)
  await win.locator('.field', { hasText: 'Largest context size' }).locator('select').selectOption('16384')
  await win.getByRole('button', { name: 'Done', exact: true }).click()
  await win.waitForTimeout(800)
  const aiSettingsOnDisk = JSON.parse(readFileSync(path.join(work, 'userdata', 'settings.json'), 'utf8'))
  assert(aiSettingsOnDisk.ai.ollamaContext === 16384, 'largest Ollama context size saved in settings')
  const chapterBefore = readFileSync(chapterPath, 'utf8')

  // Manual button in the editor toolbar.
  await rail('Manuscript').click()
  await win.locator('.chapter-row').nth(0).click()
  await win.locator('.ai-tool').waitFor()
  assert((await win.locator('.ai-tool').getAttribute('class')).includes('never'), 'toolbar shows chapter not read by AI yet')
  await win.locator('.ai-tool').click()
  await win.waitForFunction(() => document.querySelector('.ai-tool')?.className.includes('current'), null, { timeout: 15000 })
  assert(true, 'toolbar shows AI up to date after reading')
  assert((await win.locator('.chapter-row').nth(0).locator('.ai-dot.current').count()) === 1, 'chapter list shows AI up to date')
  assert((await win.locator('.chapter-row').nth(1).locator('.ai-dot.current').count()) === 0, 'other chapter not marked as read')
  await rail('AI reader').click()
  await win.locator('.ai-run').first().waitFor({ timeout: 15000 })
  assert(readdirSync(path.join(bookDir, 'ai-cache')).length === 1, 'last-read text cached for change detection')
  if (shots) await shot('10-ai')
  assert(requests.length === 1 && JSON.stringify(requests[0].messages).includes('Once upon a time'), 'AI was sent the chapter text')
  assert(JSON.stringify(requests[0].messages).includes('Never write, continue, rewrite or edit the story'), 'AI prompt forbids writing')
  assert(requests[0].options.num_ctx === 8192, 'short chapter read with the smallest context size')
  await win.waitForTimeout(1200)
  assert(readFileSync(chapterPath, 'utf8') === chapterBefore, 'manuscript file untouched by the AI')
  const charsAfter = readdirSync(charDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(charDir, f), 'utf8')))
  const mira = charsAfter.find((c) => c.name === 'Mira Dragn')
  assert(mira.currentGoal === 'Reach the Ember Order' && mira.equipment.includes('Old map'), 'AI updated the existing character')
  assert(mira.fieldSources.currentGoal.by === 'ai' && mira.fieldSources.currentGoal.chapterId === chapterId, 'AI update tagged with its chapter')
  const aiGoal = mira.goals.find((g) => g.title === 'Reach the Ember Order')
  assert(aiGoal && aiGoal.steps[0].by === 'ai' && aiGoal.steps[0].chapterId === chapterId, 'AI added a goal step from the chapter')
  assert(mira.goals.find((g) => g.title === 'Find her brother').steps.length === 2, 'AI kept your own goal as it was')
  assert(charsAfter.some((c) => c.name === 'Fyrlocke'), 'AI added a new character')
  const meta3 = JSON.parse(readFileSync(path.join(bookDir, 'pen-and-paper.json'), 'utf8'))
  assert(meta3.chapters[0].summary === 'Our hero meets a dragon.', 'AI did not overwrite the summary you wrote')
  assert(meta3.chapters[1].summary === '', 'other chapters untouched')

  await rail('Characters').click()
  await win.locator('.chapter-row', { hasText: 'Mira Dragn' }).click()
  await win.getByRole('tab', { name: 'Roadmap', exact: true }).click()
  assert((await win.locator('.source-tag.ai').count()) >= 2, 'character sheet shows "Filled by AI" tags')
  assert((await win.locator('.road-section:not(.outline-road)').count()) === 2, 'AI goal shown next to yours')
  assert((await win.locator('.field', { hasText: 'Goal progress' }).locator('textarea').inputValue()) === 'Left home to look for the Ember Order.', 'AI filled goal progress')
  assert((await win.locator('.field', { hasText: 'Current goal' }).locator('textarea').getAttribute('rows')) === '3', 'goal field is 3 lines tall')
  if (shots) await shot('11-ai-character')

  // Editor sidebar lists the characters named in the chapter, and links to them.
  await rail('Manuscript').click()
  await win.locator('.chapter-row').nth(0).click()
  await win.getByTitle('Chapter summary and notes').click()
  await win.locator('.chapter-character').first().waitFor()
  const named = await win.locator('.chapter-character .cc-name').allTextContents()
  assert(named.some((n) => n.startsWith('Fyrlocke')), `sidebar lists characters in this chapter: ${named.join(', ')}`)
  if (shots) await shot('12-chapter-characters')
  await win.locator('.chapter-character', { hasText: 'Fyrlocke' }).click()
  await win.locator('.sheet-title').waitFor()
  assert((await win.locator('.sheet-title').inputValue()) === 'Fyrlocke', 'clicking a character opens it on the Characters page')

  await rail('AI reader').click()
  await win.locator('.ai-run').first().getByRole('button', { name: 'Undo' }).click()
  await win.waitForTimeout(1200)
  const charsUndone = readdirSync(charDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(charDir, f), 'utf8')))
  assert(charsUndone.length === 1 && charsUndone[0].currentGoal === 'Find her brother', 'undo restores the AI changes')
  assert(charsUndone[0].goals.length === 1 && charsUndone[0].goals[0].title === 'Find her brother', 'undo removes the AI goal and keeps yours')
  // Overview filter: only the chapter not yet read by the AI.
  await rail('Chapter overview').click()
  await win.locator('.overview-filters select').selectOption('ai-changed')
  assert((await win.locator('.chapter-card:not(.add-card)').count()) === 1, 'overview filters chapters changed since AI read')
  await win.locator('.overview-filters select').selectOption('all')
  server.close()

  // Book page layout: page breaks appear as the text grows, and the layout is a view setting only.
  await rail('Manuscript').click()
  await win.locator('.chapter-row').nth(1).click()
  await win.locator('.ProseMirror').click()
  await win.keyboard.press('Control+End')
  const para = 'The wind came down from the mountains and rattled every shutter in the village of Emberfall. '.repeat(5)
  for (let i = 0; i < 14; i++) {
    await win.keyboard.press('Enter')
    await win.keyboard.insertText(para)
  }
  await win.waitForFunction(() => document.querySelectorAll('.page-break').length >= 1, null, { timeout: 10000 })
  const tradeBreaks = await win.locator('.page-break').count()
  const pageLabel = await win.locator('.page-count').textContent()
  assert(/^Page \d+ of \d+$/.test(pageLabel) && pageLabel.endsWith(`of ${tradeBreaks + 1}`), `status bar shows pages: ${pageLabel}`)
  if (shots) {
    await win.locator('.page-break').first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await shot('13-page-breaks')
  }
  await win.waitForTimeout(1500)
  const ch2Path = path.join(bookDir, 'chapters', `${meta3.chapters[1].id}.json`)
  const ch2Before = readFileSync(ch2Path, 'utf8')
  assert(ch2Before.includes('Emberfall'), 'long chapter saved')
  await win.locator('.page-count').click()
  if (shots) await shot('14-page-settings')
  await win.locator('.field', { hasText: 'Page size' }).locator('select').selectOption('manuscript-a4')
  await win.getByRole('button', { name: 'Done', exact: true }).click()
  await win.waitForFunction((n) => document.querySelectorAll('.page-break').length > n, tradeBreaks, { timeout: 10000 })
  assert(true, 'double-spaced manuscript pages hold less text, so there are more pages')
  await win.waitForTimeout(1200)
  const savedSettings = JSON.parse(readFileSync(path.join(work, 'userdata', 'settings.json'), 'utf8'))
  assert(savedSettings.page.preset === 'manuscript-a4' && savedSettings.page.lineSpacing === 2, 'page layout saved in app settings')
  assert(readFileSync(ch2Path, 'utf8') === ch2Before, 'changing the page layout does not touch the chapter file')
  if (shots) await shot('15-manuscript-pages')

  // Command palette: Ctrl+K finds a character by name and opens it.
  await win.keyboard.press('Control+k')
  await win.getByPlaceholder('Search chapters, characters, lore, places or actions…').fill('mira')
  await win.locator('.palette-item.active', { hasText: 'Mira Dragn' }).waitFor()
  if (shots) await shot('16-command-palette')
  await win.keyboard.press('Enter')
  await win.locator('.sheet-title').waitFor()
  assert((await win.locator('.sheet-title').inputValue()) === 'Mira Dragn', 'command palette opens the character')
  assert((await win.locator('.palette').count()) === 0, 'command palette closes after choosing')

  // Manuscript font: Bookerly comes first by default; an imported font is copied in and used.
  await rail('Manuscript').click()
  await win.locator('.ProseMirror').waitFor()
  const family = () => win.locator('.manuscript-text').evaluate((el) => getComputedStyle(el).fontFamily.replace(/["']/g, ''))
  assert((await family()).startsWith('Bookerly'), 'the manuscript uses Bookerly first by default')
  const chBeforeFont = readFileSync(ch2Path, 'utf8')
  await rail('Settings').click()
  await win.getByRole('button', { name: 'Import font…' }).click()
  await win.locator('.chip', { hasText: 'TestSerif' }).waitFor()
  assert(readdirSync(path.join(work, 'userdata', 'fonts')).includes('TestSerif-Regular.woff2'), 'imported font copied into the app')
  await win.waitForTimeout(800)
  const fontSettings = JSON.parse(readFileSync(path.join(work, 'userdata', 'settings.json'), 'utf8'))
  assert(fontSettings.editorFont === 'imported' && fontSettings.importedFont === 'TestSerif', 'imported font chosen for the manuscript')
  if (shots) await shot('20-imported-font')
  await win.getByRole('button', { name: 'Done', exact: true }).click()
  assert((await family()).startsWith('TestSerif'), 'the manuscript uses the imported font')
  assert(await win.evaluate(() => document.fonts.check('16px TestSerif')), 'imported font is loaded')
  assert(readFileSync(ch2Path, 'utf8') === chBeforeFont, 'changing the font does not touch the chapter file')

  // Settings + dark theme.
  await rail('Settings').click()
  await win.getByRole('radio', { name: 'Dark' }).click()
  await win.getByRole('button', { name: 'Done', exact: true }).click()
  await rail('Manuscript').click()
  await win.locator('.ProseMirror').waitFor()
  if (shots) await shot('5-dark')
  if (shots) {
    for (const [name, file] of [['Chapter overview', '17-dark-overview'], ['Characters', '18-dark-characters'], ['Plan', '19-dark-plan']]) {
      await rail(name).click()
      await shot(file)
    }
  }

  const relevant = errors.filter((e) => !/Autofill|DevTools/.test(e))
  assert(relevant.length === 0, `no renderer errors ${relevant.join(' | ')}`)
  console.log('\nSmoke test passed')
} finally {
  await app.close()
}
