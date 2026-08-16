import { useCallback, useState } from 'react'
import { Layout, Model, type TabNode, type IJsonModel } from 'flexlayout-react'
import 'flexlayout-react/style/dark.css'
import Watchlist from '../widgets/Watchlist'
import ChartPanel from '../widgets/ChartPanel'
import NewsFeed from '../widgets/NewsFeed'

const STORAGE_KEY = 'dd-terminal-layout-v1'

const defaultLayout: IJsonModel = {
  global: { tabEnableClose: true, tabEnableRename: false },
  borders: [],
  layout: {
    type: 'row',
    children: [
      { type: 'tabset', weight: 35, children: [{ type: 'tab', name: 'Watchlist', component: 'watchlist' }] },
      {
        type: 'row',
        weight: 65,
        children: [
          { type: 'tabset', weight: 70, children: [{ type: 'tab', name: 'Chart', component: 'chart' }] },
          { type: 'tabset', weight: 30, children: [{ type: 'tab', name: 'News', component: 'news' }] }
        ]
      }
    ]
  }
}

function loadModel(): Model {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (saved) {
    try {
      return Model.fromJson(JSON.parse(saved))
    } catch {
      // fall through to default layout
    }
  }
  return Model.fromJson(defaultLayout)
}

function factory(node: TabNode): JSX.Element | null {
  switch (node.getComponent()) {
    case 'watchlist':
      return <Watchlist />
    case 'chart':
      return <ChartPanel />
    case 'news':
      return <NewsFeed />
    default:
      return null
  }
}

export default function Workspace(): JSX.Element {
  const [model, setModel] = useState(loadModel)

  const persist = useCallback(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(model.toJson()))
  }, [model])

  const resetLayout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY)
    setModel(Model.fromJson(defaultLayout))
  }, [])

  return (
    <div className="workspace">
      <button className="workspace__reset" onClick={resetLayout}>
        Reset Layout
      </button>
      <Layout model={model} factory={factory} onModelChange={persist} />
    </div>
  )
}
