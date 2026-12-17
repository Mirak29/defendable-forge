import { useState } from 'react'
import Button from '@atlaskit/button/new'
import { Inline, Stack, Text } from '@atlaskit/primitives'
import { concepts, outcomes, type Requests, type Receipt, type Signal } from '../src/learning/taxonomy'

export type ContributionProps = {
  retentionDays?: number
  signals?: Signal[]
  contribution?: Receipt
  onContribute?: (requests: Requests | null) => void
  saving?: boolean
}

function suggestion(requests: Requests, concept: Signal['concept'], value: string) {
  const next = { ...requests }
  if (value === 'doc' || value === 'talk') next[concept] = value
  else delete next[concept]
  return next
}

function Disclosure({ contribution, retentionDays }: ContributionProps) {
  return <Text as="p">Only these signals count towards repository trends. A private code groups your contributions for up to {contribution?.keep ?? retentionDays ?? 90} days. Change size and model version help compare periods. Readers with access to all connected repositories can see shared patterns. No answers, names, PR links or badges appear in trends.</Text>
}

export function TeamChoice({ retentionDays, signals = [], contribution, onContribute, saving }: ContributionProps) {
  const [requests, setRequests] = useState<Requests>({})
  if (!signals.length || !onContribute) return null
  const choices = contribution ? contribution.requests : requests
  const disabled = Boolean(contribution ?? saving)
  return (
    <details className="def-team-choice">
      <summary>{contribution ? 'Team learning · Contributed' : 'Help your team learn · Optional'}</summary>
      <Stack space="space.100">
        <Disclosure retentionDays={retentionDays} contribution={contribution} />
        {signals.map(({ concept, outcome }) => (
          <div className="def-row" key={concept}>
            <Text weight="medium">{concepts[concept][1]} · {outcomes[outcome]}</Text>
            <select aria-label={'Suggestion for ' + concepts[concept][1]} value={choices[concept] ?? ''}
              disabled={disabled} onChange={event => setRequests(suggestion(requests, concept, event.target.value))}>
              <option value="">No suggestion</option>
              <option value="talk">Suggest a talk</option>
              <option value="doc">Suggest a guide</option>
            </select>
          </div>
        ))}
        <Text color="color.text.subtle" size="small">Withdraw here anytime. Dismissing a note or starting over removes this contribution.</Text>
        <Inline><Button isDisabled={saving} onClick={() => onContribute(contribution ? null : requests)}>
          {contribution ? 'Withdraw contribution' : 'Contribute these signals'}
        </Button></Inline>
      </Stack>
    </details>
  )
}
