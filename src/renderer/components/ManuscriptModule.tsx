import { useApp } from '../store'
import { ChapterEditor } from './ChapterEditor'
import { ChapterList } from './ChapterList'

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
          <p>Select a chapter on the left, or add a new one.</p>
        </div>
      )}
    </div>
  )
}
