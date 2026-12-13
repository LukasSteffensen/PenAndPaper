// The app is organised as modules shown in the left rail. Modules marked comingSoon are placeholders
// that get replaced here as they are built.
import type { FC } from 'react'
import { Icon } from '../components/Icons'
import { ManuscriptModule } from '../components/ManuscriptModule'
import { OverviewModule } from '../components/OverviewModule'
import { CharactersModule } from '../components/CharactersModule'
import { PlanningModule } from '../components/PlanningModule'
import { LoreModule } from '../components/LoreModule'
import { MapModule } from '../components/MapModule'
import { AiModule } from '../components/AiModule'

export type ModuleId = 'manuscript' | 'overview' | 'characters' | 'plan' | 'map' | 'lore' | 'ai'

export interface AppModule {
  id: ModuleId
  label: string
  icon: FC
  component: FC
  comingSoon?: boolean
}

export const MODULES: AppModule[] = [
  { id: 'manuscript', label: 'Manuscript', icon: Icon.manuscript, component: ManuscriptModule },
  { id: 'overview', label: 'Chapter overview', icon: Icon.overview, component: OverviewModule },
  { id: 'characters', label: 'Characters', icon: Icon.characters, component: CharactersModule },
  { id: 'plan', label: 'Plan', icon: Icon.storyline, component: PlanningModule },
  { id: 'map', label: 'Map', icon: Icon.map, component: MapModule },
  { id: 'lore', label: 'Lore', icon: Icon.lore, component: LoreModule },
  { id: 'ai', label: 'AI reader', icon: Icon.ai, component: AiModule }
]
