import { useEffect, useRef, useState } from 'react'
import { invoke } from '@forge/bridge'
import Button from '@atlaskit/button/new'
import TextArea from '@atlaskit/textarea'
import { Inline, Stack, Text } from '@atlaskit/primitives'
import Lock from '@atlaskit/icon/core/lock-locked'
import { question, waits, sampleLimit, exampleBadge } from '../src/sample'
import type { Reply } from '../src/types'
import './sample.css'

type Feedback = { pending?: boolean; note?: string; failed?: boolean; limited?: boolean }
const total = waits.reduce((sum, seconds) => sum + seconds, 0)

function Trace() {
  const [count, setCount] = useState(waits.length)
  const elapsed = waits.slice(0, count).reduce((sum, seconds) => sum + seconds, 0)
  return <div className="def-trace">
    <div className="def-row">
      <label htmlFor="sample-attempts">Adjust failed attempts</label>
      <div className="def-label">
        <input id="sample-attempts" type="range" min={1} max={waits.length} value={count}
          onChange={e => setCount(e.currentTarget.valueAsNumber)} />
        <strong>{count}</strong>
      </div>
    </div>
    <div className="def-track" aria-hidden="true">
      {waits.slice(0,count).map(seconds => <i key={seconds} style={{width: seconds / total * 100 + '%'}} />)}
      <b style={{left: 5 / total * 100 + '%'}} />
    </div>
    <div className="def-row"><span className="def-deadline">5 s deadline</span>
      <output htmlFor="sample-attempts">{elapsed} s waiting · {elapsed > 5 ? (elapsed - 5) + ' s over' : (5 - elapsed) + ' s left'}</output>
    </div>
    <Text size="small" color="color.text.subtle">Waits only, excluding request time. This code waits even after the last failure.</Text>
  </div>
}

function ReviewerPreview() {
  const badge = exampleBadge()
  return <details>
    <summary>Preview what a reviewer would see</summary>
    <strong>{badge.name}</strong>
    <p>{badge.message}</p>
    <p className="def-muted">On a real PR, only you can share this badge. Your answer and notes stay private.</p>
  </details>
}

function SampleQuestion({ reveal, answer, setAnswer }: {
  reveal: (answer: string) => void; answer: string; setAnswer: (answer: string) => void
}) {
  return <Stack space="space.150">
    <p>This change retries shipping when a payment arrives. The tests pass.</p>
    <div className="def-code">
      <strong>webhook.ts · Simplified change</strong>
      <code>+ if (processedEvents.has(id))<br />{'    '}return 200</code>
      <code>+ await withRetry(ship, {'{'}<br />{'    '}attempts: 5,<br />{'    '}baseDelayMs: 500<br />{'  '}{'}'})</code>
      <code>+ processedEvents.add(id)</code>
    </div>
    <p>After each failure, the wait doubles from half a second. The provider retries after <strong>5 seconds</strong> without a response.</p>
    <h3>{question}</h3>
    <TextArea aria-label="Your take (optional)" placeholder="Your take (optional)" minimumRows={3} maxLength={sampleLimit}
      value={answer} onChange={e => setAnswer(e.currentTarget.value)} />
    <Inline shouldWrap space="space.100" rowSpace="space.100">
      <Button appearance="primary" onClick={() => reveal(answer.trim())}>{answer.trim() ? 'Get private AI feedback' : 'Show what happens'}</Button>
      {answer.trim() && <Button onClick={() => reveal('')}>Show without AI</Button>}
    </Inline>
    <span className="def-muted">{answer.trim() ? 'AI feedback sends your answer to Forge AI. Defendable does not save it.' : 'Type a thought for private AI feedback, or skip ahead without sending anything.'}</span>
  </Stack>
}

function Discovery({ feedback, team, back, retry }: {
  feedback: Feedback; team: () => void; back: () => void; retry: () => void
}) {
  return <Stack space="space.150">
    <h3>One payment could trigger two shipments</h3>
    <p>At 5 seconds, the first handler can still be retrying. It marks the event as processed <strong>after</strong> shipping, so a second handler can start the same order.</p>
    <Trace />
    <div role="status">
      {feedback.pending && 'Preparing your private AI feedback…'}
      {feedback.failed && <div className="def-row">
        <span>AI feedback is unavailable. The example still works.</span>
        <Button onClick={retry}>Retry AI feedback</Button>
      </div>}
      {feedback.limited && 'Today’s AI feedback limit is reached. The example still works.'}
      {feedback.note && <div className="def-question"><strong>Your private AI feedback</strong><p>{feedback.note}</p></div>}
    </div>
    <p><strong>Try next</strong> · Queue shipping once per event ID, acknowledge promptly, then test two simultaneous deliveries.</p>
    <ReviewerPreview />
    <Inline shouldWrap space="space.100" rowSpace="space.100">
      <Button appearance="primary" onClick={team}>See how the team learns</Button>
      {!feedback.pending && <Button appearance="subtle" onClick={back}>Back to question</Button>}
    </Inline>
  </Stack>
}

export function Sample({ close, team, active }: { close: () => void; team: () => void; active: boolean }) {
  const [answer, setAnswer] = useState('')
  const [feedback, setFeedback] = useState<Feedback>()
  const heading = useRef<HTMLHeadingElement>(null)
  const shown = !!feedback
  useEffect(() => { if (active) heading.current?.focus() }, [shown, active])
  const reveal = (text: string) => {
    setFeedback({ pending: !!text })
    if (!text) return
    void (invoke('sample:reflect', {text}) as Promise<Reply>)
      .then(({sampleNote, problem}) => setFeedback(problem === 'limit' ? { limited: true } : { note: sampleNote, failed: !sampleNote }))
      .catch(() => setFeedback({failed:true}))
  }
  return <section className="def-sample">
    <Stack space="space.150">
      <div className="def-row">
        <h2 ref={heading} tabIndex={-1}>{shown ? 'Sample PR · Your discovery' : 'Sample PR · Payment webhook'}</h2>
        <Button appearance="subtle" onClick={close}>Exit sample</Button>
      </div>
      {feedback
        ? <Discovery feedback={feedback} team={team} back={() => setFeedback(undefined)} retry={() => reveal(answer.trim())} />
        : <SampleQuestion reveal={reveal} answer={answer} setAnswer={setAnswer} />}
    </Stack>
  </section>
}

export function StartSample({ start }: {start: () => void}) {
  return <section className="def-kickoff">
    <Stack space="space.150">
      <div className="def-row">
        <strong>Sample pull request</strong>
        <span className="def-muted">~1 min · No setup</span>
      </div>
      <h2>Is it safe to retry shipping?</h2>
      <p>Follow one payment through a code change. See what the passing tests missed.</p>
      <div><Button appearance="primary" onClick={start}>Try a sample PR</Button></div>
      <span className="def-label def-muted"><Lock label="" size="small" />Your answer stays out of the PR and team trends.</span>
    </Stack>
  </section>
}
