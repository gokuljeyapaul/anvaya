import type { Page } from '../../navigation/open-page'
import { PageFrame } from '../../components/layout/PageFrame'
import { en } from '../../copy/en'

type HomeScreenProps = Extract<Page, { show: 'home' }>

export function HomeScreen({ home: _ }: Omit<HomeScreenProps, 'show'>) {
  return (
    <PageFrame>
      <div className="stub">
        <h2>{en.pages.home}</h2>
        <p>{en.promise}</p>
      </div>
    </PageFrame>
  )
}
