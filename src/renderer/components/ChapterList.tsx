import { useState } from 'react'
import { DndContext, PointerSensor, KeyboardSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { ChapterMeta } from '../../shared/types'
import { totalWords, useApp } from '../store'
import { Icon } from './Icons'
import { AiChapterButton } from './AiChapterButton'

export const STATUS_LABEL: Record<ChapterMeta['status'], string> = {
  idea: 'Idea',
  draft: 'Draft',
  revised: 'Revised',
  final: 'Final'
}

export const fmt = (n: number) => n.toLocaleString()

function ChapterRow({ chapter, index }: { chapter: ChapterMeta; index: number }) {
  const { activeChapterId, selectChapter, updateChapter, deleteChapter } = useApp()
  const [editing, setEditing] = useState(false)
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: chapter.id })
  const active = chapter.id === activeChapterId

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`chapter-row ${active ? 'active' : ''} ${isDragging ? 'dragging' : ''}`}
      onClick={() => !editing && selectChapter(chapter.id)}
      onDoubleClick={() => setEditing(true)}
    >
      <span className="grip" {...attributes} {...listeners} title="Drag to reorder" onClick={(e) => e.stopPropagation()}>
        <Icon.grip />
      </span>
      <span className="chapter-num">{index + 1}</span>
      {editing ? (
        <input
          className="rename"
          autoFocus
          defaultValue={chapter.title}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            updateChapter(chapter.id, { title: e.target.value.trim() || chapter.title })
            setEditing(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'Escape') setEditing(false)
          }}
        />
      ) : (
        <span className="chapter-title" title={chapter.summary || 'Double-click to rename'}>
          {chapter.title}
        </span>
      )}
      <AiChapterButton chapterId={chapter.id} variant="row" />
      <span className={`status-dot ${chapter.status}`} title={STATUS_LABEL[chapter.status]} />
      <span className="chapter-words">{fmt(chapter.wordCount)}</span>
      <button
        className="icon row-delete"
        title="Delete chapter"
        onClick={(e) => {
          e.stopPropagation()
          if (confirm(`Delete "${chapter.title}"? The file is moved to the chapters/.trash folder.`)) deleteChapter(chapter.id)
        }}
      >
        <Icon.trash />
      </button>
    </li>
  )
}

export function ChapterList() {
  const { project, addChapter, moveChapter, selectChapter, activeChapterId } = useApp()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )
  if (!project) return null
  const { meta } = project
  const words = totalWords(meta)
  const pct = meta.wordTarget ? Math.min(100, (words / meta.wordTarget) * 100) : 0

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    const from = meta.chapters.findIndex((c) => c.id === e.active.id)
    const to = meta.chapters.findIndex((c) => c.id === e.over!.id)
    if (from !== -1 && to !== -1) moveChapter(from, to)
  }

  return (
    <aside className="sidebar">
      <header className="sidebar-head">
        <h1 className="book-title" title={meta.title}>
          {meta.title}
        </h1>
        {meta.author && <p className="book-author">{meta.author}</p>}
        <div className="progress" title={`${fmt(words)} of ${fmt(meta.wordTarget)} words`}>
          <div className="progress-bar" style={{ width: `${pct}%` }} />
        </div>
        <p className="progress-label">
          {fmt(words)} / {fmt(meta.wordTarget)} words
        </p>
      </header>
      <div className="sidebar-section-title">
        <span>Chapters</span>
        <button className="icon" title="Add chapter" onClick={() => selectChapter(addChapter(activeChapterId ?? undefined))}>
          <Icon.plus />
        </button>
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={meta.chapters.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          <ul className="chapter-list">
            {meta.chapters.map((c, i) => (
              <ChapterRow key={c.id} chapter={c} index={i} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {meta.chapters.length === 0 && (
        <button className="add-first" onClick={() => selectChapter(addChapter())}>
          Add your first chapter
        </button>
      )}
    </aside>
  )
}
