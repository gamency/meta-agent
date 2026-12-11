import { useState } from 'react'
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
  workspaceRoot: string
  sessionId: string
}) {
  const [view, setView] = useState<View>({ kind: 'list' })

  if (view.kind === 'new') {
    return (
      <NewProjectForm
        sessions={props.sessions}
        connection={props.connection}
        workspaceRoot={props.workspaceRoot}
        onBack={() => setView({ kind: 'list' })}
        onCreated={(project) => setView({ kind: 'overview', project })}
      />
    )
  }

  if (view.kind === 'overview') {
    return (
      <ProjectOverview
        remote={props.remote}
        sessionId={props.sessionId}
        project={view.project}
        onBack={() => setView({ kind: 'list' })}
      />
    )
  }

  return (
    <ProjectList
      remote={props.remote}
      sessionId={props.sessionId}
      onNew={() => setView({ kind: 'new' })}
      onOpen={(project) => setView({ kind: 'overview', project })}
    />
  )
}
