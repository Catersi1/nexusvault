import { useState, type FormEvent } from 'react'
import { downloadJson, uid } from '../lib/workspace'
import type { Bounty, ProjectState, WorkspaceDoc, WorkspaceSettings } from '../types'

interface Props {
  docs: WorkspaceDoc[]
  project: ProjectState
  setProject: React.Dispatch<React.SetStateAction<ProjectState>>
  settings: WorkspaceSettings
}

export function MarketplaceView({ project, setProject }: Props) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [reward, setReward] = useState(0)
  const [importance, setImportance] = useState<Bounty['importance']>('Medium')
  const [author, setAuthor] = useState('')
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({})

  const bounties = project.bounties
  const open = bounties.filter((b) => b.status === 'Open').length
  const resolved = bounties.filter((b) => b.status === 'Resolved').length
  const disputed = bounties.filter((b) => b.status === 'Disputed').length
  const answers = bounties.reduce((n, b) => n + b.answers.length, 0)

  const updateBounties = (next: Bounty[]) => {
    setProject((prev) => ({ ...prev, bounties: next, updatedAt: new Date().toISOString() }))
  }

  const createBounty = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    const bounty: Bounty = {
      id: uid(),
      title: title.trim(),
      description: description.trim(),
      rewardValue: Number(reward) || 0,
      importance,
      status: 'Open',
      answers: [],
      createdAt: new Date().toISOString(),
    }
    updateBounties([bounty, ...bounties])
    setTitle('')
    setDescription('')
    setReward(0)
    setImportance('Medium')
  }

  const addAnswer = (bountyId: string) => {
    const text = (answerDrafts[bountyId] ?? '').trim()
    if (!text) return
    updateBounties(
      bounties.map((b) =>
        b.id === bountyId
          ? {
              ...b,
              answers: [
                ...b.answers,
                {
                  id: uid(),
                  author: author.trim() || 'Anonymous',
                  text,
                  timestamp: new Date().toISOString(),
                  isVerified: false,
                  comments: [],
                },
              ],
            }
          : b,
      ),
    )
    setAnswerDrafts((draft) => ({ ...draft, [bountyId]: '' }))
  }

  const verifyAnswer = (bountyId: string, answerId: string) => {
    updateBounties(
      bounties.map((b) =>
        b.id === bountyId
          ? {
              ...b,
              answers: b.answers.map((a) => (a.id === answerId ? { ...a, isVerified: !a.isVerified } : a)),
            }
          : b,
      ),
    )
  }

  const removeAnswer = (bountyId: string, answerId: string) => {
    updateBounties(
      bounties.map((b) =>
        b.id === bountyId ? { ...b, answers: b.answers.filter((a) => a.id !== answerId) } : b,
      ),
    )
  }

  const setStatus = (bountyId: string, status: Bounty['status']) => {
    updateBounties(bounties.map((b) => (b.id === bountyId ? { ...b, status } : b)))
  }

  const deleteBounty = (bountyId: string) => {
    updateBounties(bounties.filter((b) => b.id !== bountyId))
  }

  return (
    <div className="workspace-page">
      <div className="card marketplace-card">
        <div className="card-head">
          <div>
            <h4>Marketplace / Bounties</h4>
            <span className="muted tiny">
              {bounties.length} bounties · {open} open · {resolved} resolved · {disputed} disputed · {answers}{' '}
              answer{answers === 1 ? '' : 's'}
            </span>
          </div>
          <div className="row">
            <button
              className="btn small ghost"
              onClick={() => downloadJson('documind-marketplace.json', project.bounties)}
            >
              Export bounties
            </button>
          </div>
        </div>

        <form className="bounty-form" onSubmit={createBounty}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Bounty title" />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What are you looking for?"
          />
          <input
            type="number"
            min={0}
            value={reward}
            onChange={(e) => setReward(Number(e.target.value))}
            placeholder="Reward"
          />
          <select value={importance} onChange={(e) => setImportance(e.target.value as Bounty['importance'])}>
            <option>Low</option>
            <option>Medium</option>
            <option>High</option>
            <option>Critical</option>
          </select>
          <button className="btn tiny">Post bounty</button>
        </form>

        <div className="bounty-list">
          {bounties.length === 0 && (
            <div className="empty-inline">
              <h5>No bounties yet</h5>
              <p className="muted tiny">Post a bounty for a missing fact, document, or lead. Answers can be verified by the poster.</p>
            </div>
          )}
          {bounties.map((bounty) => (
            <article className="bounty-card" key={bounty.id}>
              <div className="bounty-head">
                <div>
                  <h5>{bounty.title}</h5>
                  <span className="muted tiny">
                    {bounty.importance} · reward {bounty.rewardValue} · {bounty.status} ·{' '}
                    {new Date(bounty.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <div className="row">
                  <select
                    className="sort"
                    aria-label="Bounty status"
                    value={bounty.status}
                    onChange={(e) => setStatus(bounty.id, e.target.value as Bounty['status'])}
                  >
                    <option>Open</option>
                    <option>Resolved</option>
                    <option>Disputed</option>
                  </select>
                  <button className="btn tiny ghost" onClick={() => deleteBounty(bounty.id)}>
                    Delete
                  </button>
                </div>
              </div>
              {bounty.description && <p>{bounty.description}</p>}
              <div className="answers">
                <b>Answers ({bounty.answers.length})</b>
                <ul>
                  {bounty.answers.length === 0 && <li className="muted">No answers yet.</li>}
                  {bounty.answers.map((answer) => (
                    <li key={answer.id}>
                      <div className="answer-head">
                        <b>{answer.author}</b>
                        <span className={`chip ${answer.isVerified ? 'verified' : ''}`}>
                          {answer.isVerified ? 'Verified' : 'Unverified'}
                        </span>
                        <span className="muted tiny">{new Date(answer.timestamp).toLocaleString()}</span>
                      </div>
                      <p>{answer.text}</p>
                      <div className="row">
                        <button className="btn tiny ghost" onClick={() => verifyAnswer(bounty.id, answer.id)}>
                          {answer.isVerified ? 'Unverify' : 'Verify'}
                        </button>
                        <button className="btn tiny ghost" onClick={() => removeAnswer(bounty.id, answer.id)}>
                          Remove
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="answer-form">
                <input
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Your name (optional)"
                />
                <input
                  value={answerDrafts[bounty.id] ?? ''}
                  onChange={(e) =>
                    setAnswerDrafts((draft) => ({ ...draft, [bounty.id]: e.target.value }))
                  }
                  placeholder="Write an answer…"
                />
                <button className="btn tiny" onClick={() => addAnswer(bounty.id)}>
                  Answer
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  )
}