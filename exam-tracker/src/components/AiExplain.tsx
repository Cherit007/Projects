import { useState } from 'react'
import {
  cachedExplanation,
  explainQuestion,
  isAiExplainConfigured,
  providerLabel,
  type AiExplanation,
} from '../utils/aiExplain'
import type { AnswerKey, BankQuestion } from '../utils/questionBank'

/** Mount with a `key` per question so state resets when the question changes. */
export function AiExplain({
  question,
  choice,
}: {
  question: BankQuestion
  choice: AnswerKey | null
}) {
  const [result, setResult] = useState<AiExplanation | null>(() =>
    isAiExplainConfigured ? cachedExplanation(question, choice) : null,
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!isAiExplainConfigured || !question.stem) return null

  const run = async () => {
    setBusy(true)
    setError('')
    try {
      setResult(await explainQuestion(question, choice))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI explanation failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ob-ai-explain" aria-live="polite">
      {result ? (
        <>
          <p className="ob-ai-explain-text">{result.text}</p>
          <small>
            Explained by {providerLabel(result.provider)}. AI can make mistakes.
          </small>
        </>
      ) : (
        <button
          type="button"
          className="ob-btn light"
          disabled={busy}
          onClick={() => void run()}
        >
          {busy ? 'Explaining…' : 'Explain with AI'}
        </button>
      )}
      {error && <p className="ob-ai-explain-error">{error}</p>}
    </div>
  )
}
