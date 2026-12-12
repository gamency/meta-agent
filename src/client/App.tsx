import { useState } from 'react'
import { usePinnedRoot } from './usePinnedRoot'
import { ProjectList } from './ProjectList'
import { NewProjectForm } from './NewProjectForm'
import { ProjectOverview } from './ProjectOverview'

type View =
  | { kind: 'list' }
  | { kind: 'new' }
  | { kind: 'overview'; project: string; path: string }

export function App(props: {
  remote: any
  sessions: any
  connection: any
  pickDirectory: () => Promise<string | null>
  workspaces: any
}) {
  const [view, setView] = useState<View>({ kind: 'list' })
  // workspace 根钉住（不随"当前会话"漂移——Generate 的项目会话 cwd 是项目目录本身）
  const pinned = usePinnedRoot(props.sessions)

  if (view.kind === 'new') {
    return (
      <NewProjectForm
        remote={props.remote}
        connection={props.connection}
        pickDirectory={props.pickDirectory}
        workspaceRoot={pinned.root}
        onBack={() => setView({ kind: 'list' })}
        onCreated={(project) => setView({ kind: 'overview', project, path: `${pinned.root}/${project}` })}
      />
    )
  }

  if (view.kind === 'overview') {
    return (
      <ProjectOverview
        remote={props.remote}
        sessions={props.sessions}
        projectPath={view.path}
        onBack={() => setView({ kind: 'list' })}
      />
    )
  }

  return (
    <ProjectList
      remote={props.remote}
      sessionId={pinned.sessionId}
      root={pinned.root}
      workspaces={props.workspaces}
      sessions={props.sessions}
      onNew={() => setView({ kind: 'new' })}
      onOpen={(project, path) => setView({ kind: 'overview', project, path })}
    />
  )
}
