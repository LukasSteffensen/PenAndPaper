import { useApp } from '../store'
import { ChapterEditor } from './ChapterEditor'
import { ChapterList } from './ChapterList'
import { Icon } from './Icons'

export function ManuscriptModule() {
  const activeChapterId = useApp((s) => s.activeChapterId)
  const focusMode = useApp((s) => s.focusMode)
  const language = useApp((s) => s.project?.meta.language)
  const exists = useApp((s) => s.project?.meta.chapters.some((c) => c.id === s.activeChapterId))

  return (
    <div className="manuscript">
      {!focusMode && <ChapterList />}
      {activeChapterId && exists ? (
        <ChapterEditor key={`${activeChapterId}:${language}`} chapterId={activeChapterId} />
      ) : (
        <div className="empty-editor">
          <span className="empty-icon">
            <Icon.manuscript />
          </span>
          <h2>Pick a chapter</h2>
          <p>Choose a chapter on the left, or add a new one to start writing.</p>
        </div>
      )}
    </div>
  )
}
