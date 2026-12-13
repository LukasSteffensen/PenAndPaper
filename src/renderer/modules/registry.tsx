// The app is organised as modules shown in the left rail. Modules marked comingSoon are placeholders
// that get replaced here as they are built.
import type { FC } from 'react'
import { Icon } from '../components/Icons'
import { ManuscriptModule } from '../components/ManuscriptModule'
import { OverviewModule } from '../components/OverviewModule'
import { ComingSoon } from '../components/ComingSoon'
import { CharactersModule } from '../components/CharactersModule'

export type ModuleId = 'manuscript' | 'overview' | 'characters' | 'storyline' | 'map' | 'lore'

export interface AppModule {
  id: ModuleId
  label: string
  icon: FC
  component: FC
  comingSoon?: boolean
}

const soon = (title: string, text: string): FC => () => <ComingSoon title={title} text={text} />

export const MODULES: AppModule[] = [
  { id: 'manuscript', label: 'Manuscript', icon: Icon.manuscript, component: ManuscriptModule },
  { id: 'overview', label: 'Chapter overview', icon: Icon.overview, component: OverviewModule },
  { id: 'characters', label: 'Characters', icon: Icon.characters, component: CharactersModule },
  {
    id: 'storyline',
    label: 'Storyline',
    icon: Icon.storyline,
    comingSoon: true,
    component: soon('Storyline', 'A timeline of plot threads and events across your chapters is coming in a later version.')
  },
  {
    id: 'map',
    label: 'Map',
    icon: Icon.map,
    comingSoon: true,
    component: soon('Map', 'Maps of your world with pinned places are coming in a later version.')
  },
  {
    id: 'lore',
    label: 'Lore',
    icon: Icon.lore,
    comingSoon: true,
    component: soon('Lore', 'A wiki for places, factions, history and magic systems is coming in a later version.')
  }
]
