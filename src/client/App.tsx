import { useState } from 'react'
import { usePinnedRoot } from './usePinnedRoot'
import { ProjectList } from './ProjectList'
import { NewProjectForm } from './NewProjectForm'
import { ProjectOverview } from './ProjectOverview'

type View =
  | { kind: 'list' }
  | { kind: 'new' }
  | { kind: 'overview'; project: string }

export function App(props: {
  remote: any
  sessions: any
  connection: any
}) {
  const [view, setView] = useState<View>({ kind: 'list' })
  // workspace 根钉住（不随"当前会话"漂移——Generate 的项目会话 cwd 是项目目录本身）
  const pinned = usePinnedRoot(props.sessions)

  if (view.kind === 'new') {
    return (
      <NewProjectForm
        remote={props.remote}
        connection={props.connection}
        workspaceRoot={pinned.root}
        onBack={() => setView({ kind: 'list' })}
        onCreated={(project) => setView({ kind: 'overview', project })}
      />
    )
  }

  if (view.kind === 'overview') {
    return (
      <ProjectOverview
        remote={props.remote}
        sessionId={pinned.sessionId}
        workspaceRoot={pinned.root}
        project={view.project}
        onBack={() => setView({ kind: 'list' })}
      />
    )
  }

  return (
    <ProjectList
      remote={props.remote}
      sessionId={pinned.sessionId}
      onNew={() => setView({ kind: 'new' })}
      onOpen={(project) => setView({ kind: 'overview', project })}
    />
  )
}
