import type { DocJSON } from '../../shared/types'

const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu

export function countWords(text: string): number {
  let n = 0
  for (const _ of text.matchAll(WORD_RE)) n++
  return n
}

/** Plain text of a document, with blank lines between blocks. */
export function docToText(doc: DocJSON): string {
  const blocks: string[] = []
  const inline = (node: DocJSON): string => {
    if (node.type === 'text') return node.text ?? ''
    if (node.type === 'hardBreak') return '\n'
    return (node.content ?? []).map(inline).join('')
  }
  const walk = (node: DocJSON) => {
    switch (node.type) {
      case 'paragraph':
      case 'heading':
        blocks.push(inline(node))
        break
      case 'horizontalRule':
        blocks.push('* * *')
        break
      default:
        ;(node.content ?? []).forEach(walk)
    }
  }
  walk(doc)
  return blocks.join('\n\n')
}

export function countDocWords(doc: DocJSON): number {
  return countWords(docToText(doc))
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const escapeMd = (s: string) => s.replace(/([\\`*_[\]#<>])/g, '\\$1')

function wrapMarks(text: string, marks: DocJSON['marks'], format: 'md' | 'html'): string {
  let out = text
  for (const mark of marks ?? []) {
    if (format === 'md') {
      if (mark.type === 'bold') out = `**${out}**`
      else if (mark.type === 'italic') out = `*${out}*`
      else if (mark.type === 'strike') out = `~~${out}~~`
      else if (mark.type === 'code') out = `\`${out}\``
      else if (mark.type === 'underline') out = `<u>${out}</u>`
    } else {
      if (mark.type === 'bold') out = `<strong>${out}</strong>`
      else if (mark.type === 'italic') out = `<em>${out}</em>`
      else if (mark.type === 'strike') out = `<s>${out}</s>`
      else if (mark.type === 'code') out = `<code>${out}</code>`
      else if (mark.type === 'underline') out = `<u>${out}</u>`
    }
  }
  return out
}

function inlineTo(node: DocJSON, format: 'md' | 'html'): string {
  return (node.content ?? [])
    .map((child) => {
      if (child.type === 'text') {
        const text = format === 'md' ? escapeMd(child.text ?? '') : escapeHtml(child.text ?? '')
        return wrapMarks(text, child.marks, format)
      }
      if (child.type === 'hardBreak') return format === 'md' ? '  \n' : '<br />'
      return inlineTo(child, format)
    })
    .join('')
}

const alignStyle = (node: DocJSON) => {
  const a = node.attrs?.textAlign
  return a && a !== 'left' ? ` style="text-align:${escapeHtml(String(a))}"` : ''
}

export function docToMarkdown(doc: DocJSON): string {
  const out: string[] = []
  const walk = (node: DocJSON, prefix = ''): void => {
    switch (node.type) {
      case 'doc':
        node.content?.forEach((c) => walk(c, prefix))
        return
      case 'paragraph':
        out.push(prefix + inlineTo(node, 'md'))
        return
      case 'heading':
        out.push(prefix + '#'.repeat(Number(node.attrs?.level ?? 1)) + ' ' + inlineTo(node, 'md'))
        return
      case 'horizontalRule':
        out.push(prefix + '* * *')
        return
      case 'blockquote':
        node.content?.forEach((c) => walk(c, prefix + '> '))
        return
      case 'bulletList':
      case 'orderedList':
        node.content?.forEach((item, i) => {
          const marker = node.type === 'bulletList' ? '- ' : `${i + 1}. `
          const text = (item.content ?? []).map((c) => inlineTo(c, 'md')).join(' ')
          out.push(prefix + marker + text)
        })
        return
      default:
        node.content?.forEach((c) => walk(c, prefix))
    }
  }
  walk(doc)
  return out.join('\n\n')
}

export function docToHtml(doc: DocJSON): string {
  const walk = (node: DocJSON): string => {
    switch (node.type) {
      case 'doc':
        return (node.content ?? []).map(walk).join('\n')
      case 'paragraph':
        return `<p${alignStyle(node)}>${inlineTo(node, 'html')}</p>`
      case 'heading': {
        const l = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1)))
        return `<h${l}${alignStyle(node)}>${inlineTo(node, 'html')}</h${l}>`
      }
      case 'horizontalRule':
        return '<hr />'
      case 'blockquote':
        return `<blockquote>${(node.content ?? []).map(walk).join('')}</blockquote>`
      case 'bulletList':
        return `<ul>${(node.content ?? []).map(walk).join('')}</ul>`
      case 'orderedList':
        return `<ol>${(node.content ?? []).map(walk).join('')}</ol>`
      case 'listItem':
        return `<li>${(node.content ?? []).map(walk).join('')}</li>`
      default:
        return (node.content ?? []).map(walk).join('')
    }
  }
  return walk(doc)
}

export interface BookForExport {
  title: string
  author: string
  chapters: { title: string; doc: DocJSON }[]
}

export function bookToMarkdown(book: BookForExport): string {
  const parts = [`# ${escapeMd(book.title)}`]
  if (book.author) parts.push(`*${escapeMd(book.author)}*`)
  for (const ch of book.chapters) parts.push(`## ${escapeMd(ch.title)}`, docToMarkdown(ch.doc))
  return parts.join('\n\n') + '\n'
}

export function bookToText(book: BookForExport): string {
  const parts = [book.title.toUpperCase()]
  if (book.author) parts.push(book.author)
  for (const ch of book.chapters) parts.push('', ch.title, '', docToText(ch.doc))
  return parts.join('\n\n') + '\n'
}

export function bookToHtml(book: BookForExport): string {
  const chapters = book.chapters
    .map((ch) => `<section class="chapter">\n<h2>${escapeHtml(ch.title)}</h2>\n${docToHtml(ch.doc)}\n</section>`)
    .join('\n')
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(book.title)}</title>
<style>
body { font-family: Georgia, 'Times New Roman', serif; max-width: 40em; margin: 3em auto; line-height: 1.6; padding: 0 1em; }
h1 { text-align: center; } .author { text-align: center; font-style: italic; }
.chapter { page-break-before: always; } hr { border: none; text-align: center; } hr::after { content: '* * *'; }
</style>
</head>
<body>
<h1>${escapeHtml(book.title)}</h1>
${book.author ? `<p class="author">${escapeHtml(book.author)}</p>` : ''}
${chapters}
</body>
</html>
`
}
