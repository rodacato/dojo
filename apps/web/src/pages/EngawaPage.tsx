import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Group as PanelGroup, Panel, Separator as PanelResizeHandle } from 'react-resizable-panels'
import { api, ApiError } from '../lib/api'
import { CodeEditor } from '../components/ui/CodeEditor'
import { Modal } from '../components/ui/Modal'
import { LogoWordmark } from '../components/Logo'
import { TurnstileWidget, type TurnstileHandle } from '../components/ui/TurnstileWidget'
import { useAuth } from '../context/AuthContext'
import { useIsMobile } from '../hooks/useIsMobile'
import { trackEvent } from '../lib/metrics'
import { TURNSTILE_SITE_KEY } from '../lib/config'

// Source of truth for the dropdowns. Keep in sync with
// scripts/piston-reprovision.sh — see spec 027 §1.4.
interface RuntimeSpec {
  label: string
  language: string
  editorLanguage: EditorLanguage
  versions: {
    default: string
    advanced: string[]
  }
  starterCode: string
}

type EditorLanguage = NonNullable<Parameters<typeof CodeEditor>[0]['language']>

const RUNTIMES: readonly RuntimeSpec[] = [
  {
    label: 'TypeScript',
    language: 'typescript',
    editorLanguage: 'typescript',
    versions: { default: '5.0.3', advanced: [] },
    starterCode: `const greeting: string = "dojo_"\nconsole.log(greeting)\n`,
  },
  {
    label: 'Python',
    language: 'python',
    editorLanguage: 'python',
    versions: { default: '3.12.0', advanced: ['3.10.0'] },
    starterCode: `print("dojo_")\n`,
  },
  {
    label: 'Go',
    language: 'go',
    editorLanguage: 'javascript',
    versions: { default: '1.16.2', advanced: [] },
    starterCode: `package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("dojo_")\n}\n`,
  },
  {
    label: 'Ruby',
    language: 'ruby',
    editorLanguage: 'javascript',
    versions: { default: '3.0.1', advanced: [] },
    starterCode: `puts "dojo_"\n`,
  },
  {
    label: 'Rust',
    language: 'rust',
    editorLanguage: 'javascript',
    versions: { default: '1.68.2', advanced: [] },
    starterCode: `fn main() {\n    println!("dojo_");\n}\n`,
  },
  {
    label: 'SQL',
    language: 'sql',
    editorLanguage: 'sql',
    versions: { default: '3.36.0', advanced: [] },
    starterCode: `SELECT 'dojo_' AS greeting;\n`,
  },
] as const

interface RunState {
  status: 'idle' | 'running' | 'ok' | 'error'
  stdout: string
  stderr: string
  exitCode: number | null
  runtimeMs: number | null
  errorMessage: string | null
}

interface AskState {
  open: boolean
  status: 'idle' | 'streaming' | 'done' | 'error'
  question: string
  answer: string
  errorMessage: string | null
}

const INITIAL_ASK: AskState = {
  open: false,
  status: 'idle',
  question: '',
  answer: '',
  errorMessage: null,
}

const INITIAL_RUN: RunState = {
  status: 'idle',
  stdout: '',
  stderr: '',
  exitCode: null,
  runtimeMs: null,
  errorMessage: null,
}

export function EngawaPage() {
  const { language: urlLanguage } = useParams<{ language?: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()

  const initialRuntime = findRuntime(urlLanguage) ?? RUNTIMES[0]!
  const [selectedLanguage, setSelectedLanguage] = useState(initialRuntime.language)
  const [selectedVersion, setSelectedVersion] = useState(initialRuntime.versions.default)
  const [code, setCode] = useState(initialRuntime.starterCode)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [run, setRun] = useState<RunState>(INITIAL_RUN)
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const turnstileRef = useRef<TurnstileHandle>(null)
  const [ask, setAsk] = useState<AskState>(INITIAL_ASK)

  const runtime = useMemo(
    () => RUNTIMES.find((r) => r.language === selectedLanguage) ?? RUNTIMES[0]!,
    [selectedLanguage],
  )
  const availableVersions = useMemo(() => {
    const { default: def, advanced } = runtime.versions
    return showAdvanced ? [def, ...advanced] : [def]
  }, [runtime, showAdvanced])

  const requiresTurnstile = Boolean(TURNSTILE_SITE_KEY)
  const runDisabled =
    run.status === 'running' ||
    code.trim().length === 0 ||
    (requiresTurnstile && !turnstileToken)

  function changeLanguage(next: string): void {
    const nextRuntime = RUNTIMES.find((r) => r.language === next)
    if (!nextRuntime) return
    setSelectedLanguage(next)
    setSelectedVersion(nextRuntime.versions.default)
    setCode(nextRuntime.starterCode)
    setRun(INITIAL_RUN)
    navigate(`/engawa/${next}`, { replace: true })
  }

  function trackRun(extra: Record<string, unknown>): void {
    trackEvent('playground_run', {
      language: selectedLanguage,
      version: selectedVersion,
      authed: Boolean(user),
      ...extra,
    })
  }

  async function handleRun(): Promise<void> {
    if (run.status === 'running') return
    if (requiresTurnstile && !turnstileToken) {
      setRun({
        ...INITIAL_RUN,
        status: 'error',
        errorMessage: 'Bot check is still loading. Try again in a moment.',
      })
      return
    }
    setRun({ ...INITIAL_RUN, status: 'running' })
    try {
      const result = await api.playground.run({
        language: selectedLanguage,
        version: selectedVersion,
        code,
        ...(turnstileToken ? { turnstileToken } : {}),
      })
      setRun({
        status: result.exitCode === 0 ? 'ok' : 'error',
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        runtimeMs: result.runtimeMs,
        errorMessage: null,
      })
      trackRun({ exitCode: result.exitCode, runtimeMs: result.runtimeMs, codeChars: code.length })
    } catch (err) {
      const message = err instanceof ApiError ? describeApiError(err) : messageFromError(err, 'Run failed.')
      setRun({ ...INITIAL_RUN, status: 'error', errorMessage: message })
      trackRun({ exitCode: null, error: err instanceof ApiError ? err.message : 'unknown' })
    } finally {
      // Turnstile tokens are single-use server-side. Reset the widget
      // so the next run has a fresh token ready.
      setTurnstileToken(null)
      turnstileRef.current?.reset()
    }
  }

  function handleCtaClick(location: 'topbar' | 'banner'): void {
    trackEvent('playground_cta_click', {
      location,
      authed: Boolean(user),
      language: selectedLanguage,
    })
  }

  async function handleAsk(): Promise<void> {
    if (ask.status === 'streaming') return
    if (!ask.question.trim()) return
    setAsk((a) => ({ ...a, status: 'streaming', answer: '', errorMessage: null }))
    try {
      const askPayload: { question: string; code?: string; language?: string } = {
        question: ask.question.trim(),
      }
      if (code.trim()) {
        askPayload.code = code
        askPayload.language = selectedLanguage
      }
      for await (const chunk of api.playground.askSensei(askPayload)) {
        setAsk((a) => ({ ...a, answer: a.answer + chunk }))
      }
      setAsk((a) => ({ ...a, status: 'done' }))
    } catch (err) {
      const message = describeAskError(err)
      setAsk((a) => ({ ...a, status: 'error', errorMessage: message }))
    }
  }

  const ctaHref = user ? '/katas' : '/'
  const isMobile = useIsMobile()

  const runControls = (
    <>
      <RunStatusChip run={run} />
      <div className="ml-auto flex items-center gap-2 md:gap-3">
        {user && (
          <button
            type="button"
            onClick={() => setAsk((a) => ({ ...a, open: true }))}
            className="font-mono text-xs tracking-[0.04em] uppercase border border-border text-secondary hover:border-primary hover:text-primary transition-colors px-3 h-11 md:h-7 inline-flex items-center rounded-sm"
          >
            Ask the sensei
          </button>
        )}
        {user ? (
          <button
            type="button"
            onClick={handleRun}
            disabled={runDisabled}
            className="font-mono text-xs tracking-[0.04em] uppercase bg-accent text-on-accent hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors px-5 md:px-3 h-11 md:h-7 inline-flex items-center gap-1.5 rounded-sm"
          >
            {run.status === 'running' ? (
              <>
                Running{' '}<span className="animate-cursor leading-none" aria-hidden>_</span>
              </>
            ) : (
              <>▶ Run</>
            )}
          </button>
        ) : (
          <span className="font-mono text-xs text-secondary">sign in to run code</span>
        )}
      </div>
    </>
  )

  return (
    <div
      className={`${user ? 'h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] md:h-dvh' : 'h-dvh'} bg-page text-primary flex flex-col overflow-hidden`}
    >
      {/* Header. Authed users get chrome from the sidebar, so the logo
          + Dashboard chip collapse into a single inline CTA line. */}
      {user ? (
        <header className="flex items-center justify-between gap-4 px-4 py-1.5 border-b border-border/30 shrink-0 text-xs font-mono text-secondary">
          <span className="text-secondary">playground</span>
          <Link
            to={ctaHref}
            onClick={() => handleCtaClick('banner')}
            className="hover:text-secondary transition-colors truncate"
          >
            <span className="max-md:hidden">like running code? </span>
            <span className="text-accent-text">practice with a kata →</span>
          </Link>
          <span className="max-md:hidden shrink-0 text-secondary">sandbox · not graded</span>
        </header>
      ) : (
        <header className="flex items-center justify-between gap-4 px-4 py-2 border-b border-border/30 shrink-0">
          <Link to="/" className="shrink-0">
            <LogoWordmark />
          </Link>
          <Link
            to={ctaHref}
            onClick={() => handleCtaClick('topbar')}
            className="max-md:min-h-11 inline-flex items-center text-xs font-mono text-secondary hover:text-primary transition-colors px-2.5 py-1 border border-border/40 rounded-sm hover:border-primary shrink-0"
          >
            Sign in
          </Link>
        </header>
      )}

      {/* Toolbar: the selectors, plus the run controls from md up. Below md those sit in the run bar (D59). */}
      <div className="h-14 md:h-12 flex items-center gap-2 md:gap-3 px-4 border-b border-border bg-surface/40 shrink-0">
        <DropdownLabel label="Language" className="max-md:flex-1 max-md:min-w-0">
          <select
            aria-label="Language"
            value={selectedLanguage}
            onChange={(e) => changeLanguage(e.target.value)}
            className="bg-page border border-border rounded-sm px-2 h-11 md:h-7 max-md:w-full text-primary text-xs font-mono focus:outline-none focus:border-accent transition-colors"
          >
            {RUNTIMES.map((r) => (
              <option key={r.language} value={r.language}>
                {r.label}
              </option>
            ))}
          </select>
        </DropdownLabel>
        <DropdownLabel label="Version">
          <select
            aria-label="Version"
            value={selectedVersion}
            onChange={(e) => setSelectedVersion(e.target.value)}
            className="bg-page border border-border rounded-sm px-2 h-11 md:h-7 text-primary text-xs font-mono tabular-nums focus:outline-none focus:border-accent transition-colors"
          >
            {availableVersions.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </DropdownLabel>
        {runtime.versions.advanced.length > 0 && (
          <button
            type="button"
            onClick={() => setShowAdvanced((s) => !s)}
            className="shrink-0 h-11 md:h-auto font-mono text-xs tracking-[0.04em] text-secondary hover:text-primary transition-colors"
          >
            {showAdvanced ? '— hide older' : '+ older'}
          </button>
        )}

        {!isMobile && <div className="ml-auto flex items-center gap-3">{runControls}</div>}
      </div>

      {/* One layout at a time: the panel group sets display inline, so a class cannot hide it. */}
      <div className="flex-1 min-h-0">
        {isMobile ? (
          <div className="flex flex-col h-full">
            <div className="flex-1 min-h-0">
              <CodeEditor
                value={code}
                onChange={setCode}
                language={runtime.editorLanguage}
                placeholder="write some code and hit run"
              />
            </div>
            <div className="border-t border-border/30 max-h-[40vh] overflow-y-auto">
              <OutputPane run={run} />
            </div>
          </div>
        ) : (
          <PanelGroup orientation="horizontal" className="h-full">
            <Panel defaultSize={62} minSize={30}>
              <CodeEditor
                value={code}
                onChange={setCode}
                language={runtime.editorLanguage}
                placeholder="write some code and hit run"
              />
            </Panel>
            <PanelResizeHandle className="w-px bg-border hover:bg-secondary cursor-col-resize transition-colors" />
            <Panel defaultSize={38} minSize={20}>
              <OutputPane run={run} />
            </Panel>
          </PanelGroup>
        )}
      </div>

      {/* Turnstile widget — renders inline only when Cloudflare decides a
          human challenge is required (appearance: 'interaction-only').
          No-op when VITE_TURNSTILE_SITE_KEY is empty; the API middleware
          must also be disabled in that case. Kept in a slim slot above
          the footer so the challenge UI is reachable when it appears. */}
      {user && TURNSTILE_SITE_KEY && (
        <div className="shrink-0 px-4 py-1 empty:hidden">
          <TurnstileWidget
            ref={turnstileRef}
            siteKey={TURNSTILE_SITE_KEY}
            onToken={setTurnstileToken}
          />
        </div>
      )}

      {isMobile && (
        <div
          role="group"
          aria-label="Run"
          className="h-15 flex items-center gap-2 px-4 border-t border-border bg-surface/40 shrink-0"
        >
          {runControls}
        </div>
      )}

      {/* Ask-the-sensei modal — authed only. Token-by-token answer
          stream, hard daily quota enforced server-side, disclaimer
          baked into the panel so the learner never confuses this with
          graded practice. */}
      {user && (
        <Modal
          open={ask.open}
          onClose={() => setAsk(INITIAL_ASK)}
          flow={ask.status === 'streaming'}
          label="Ask the sensei"
        >
          <div className="p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs text-secondary">ask the sensei</span>
              <button
                type="button"
                onClick={() => setAsk(INITIAL_ASK)}
                disabled={ask.status === 'streaming'}
                className="text-secondary hover:text-primary text-xs font-mono disabled:opacity-40"
                aria-label="close"
              >
                ✕
              </button>
            </div>
            <textarea
              value={ask.question}
              onChange={(e) => setAsk((a) => ({ ...a, question: e.target.value }))}
              placeholder="ask anything about the code on the left, a concept, or a pattern..."
              rows={3}
              maxLength={2000}
              disabled={ask.status === 'streaming'}
              className="w-full bg-surface/40 border border-border/40 rounded-sm p-2 font-mono text-xs text-primary focus:outline-none focus:border-accent resize-none"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-secondary text-xs font-mono">
                {ask.question.length}/2000
              </span>
              <button
                type="button"
                onClick={handleAsk}
                disabled={ask.status === 'streaming' || !ask.question.trim()}
                className="px-3 py-1 bg-accent text-on-accent font-mono text-xs rounded-sm hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {ask.status === 'streaming' ? 'thinking...' : 'ask'}
              </button>
            </div>
            {(ask.answer || ask.status === 'error') && (
              <div className="border-t border-border/30 pt-3 max-h-[40vh] overflow-y-auto">
                {ask.status === 'error' ? (
                  <p className="font-mono text-xs text-danger-text whitespace-pre-wrap">
                    {ask.errorMessage}
                  </p>
                ) : (
                  <p className="font-mono text-xs text-secondary whitespace-pre-wrap">
                    {ask.answer}
                    {ask.status === 'streaming' && (
                      <span className="inline-block w-1 h-3 bg-accent/70 ml-0.5 animate-pulse" />
                    )}
                  </p>
                )}
              </div>
            )}
            <p className="text-secondary text-xs font-mono leading-snug border-t border-border/30 pt-2">
              free exploration tool, not graded practice. kata is where the sensei actually evaluates.
            </p>
          </div>
        </Modal>
      )}

      {/* Anonymous footer only; authed users already get the sidebar. */}
      {!user && (
        <footer className="shrink-0 border-t border-border/20 bg-page px-4 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] flex items-center justify-between text-secondary text-xs font-mono">
          <span>sandbox · not graded</span>
        </footer>
      )}
    </div>
  )
}

function DropdownLabel({
  label,
  className = '',
  children,
}: Readonly<{ label: string; className?: string; children: React.ReactNode }>) {
  return (
    <label className={`inline-flex items-center gap-2 ${className}`}>
      <span className="font-mono text-xs tracking-[0.08em] uppercase text-secondary max-md:sr-only">{label}</span>
      {children}
    </label>
  )
}

function RunStatusChip({ run }: Readonly<{ run: RunState }>) {
  if (run.status === 'idle') {
    return (
      <span className="font-mono text-xs tracking-[0.08em] uppercase text-secondary border border-border bg-elevated px-2 py-0.5 rounded-sm">
        Ready
      </span>
    )
  }
  if (run.status === 'running') {
    return (
      <span className="font-mono text-xs tracking-[0.08em] uppercase text-warning-text border border-warning/40 bg-warning/10 px-2 py-0.5 rounded-sm inline-flex items-center">
        Running{' '}<span className="animate-cursor ml-0.5" aria-hidden>_</span>
      </span>
    )
  }
  if (run.status === 'ok') {
    return (
      <span className="font-mono text-xs tracking-[0.08em] uppercase text-success-text border border-success/40 bg-success/10 px-2 py-0.5 rounded-sm tabular-nums">
        OK · exit {run.exitCode ?? 0}
        {run.runtimeMs != null && ` · ${run.runtimeMs}ms`}
      </span>
    )
  }
  return (
    <span className="font-mono text-xs tracking-[0.08em] uppercase text-danger-text border border-danger/40 bg-danger/10 px-2 py-0.5 rounded-sm tabular-nums">
      {run.exitCode == null ? 'Error · no result' : `Error · exit ${run.exitCode}`}
    </span>
  )
}

function OutputPane({ run }: Readonly<{ run: RunState }>) {
  return (
    <div
      role="region"
      aria-label="Output"
      aria-live="polite"
      className="h-full overflow-y-auto bg-surface/40 px-4 py-3 font-mono text-xs"
    >
      <OutputPanel run={run} />
    </div>
  )
}

function OutputPanel({ run }: Readonly<{ run: RunState }>) {
  if (run.status === 'idle') {
    return <p className="text-secondary">output will appear here.</p>
  }
  if (run.status === 'running') {
    return <p className="text-accent animate-pulse">executing...</p>
  }
  if (run.status === 'error' && run.errorMessage) {
    return <p className="text-danger-text whitespace-pre-wrap">{run.errorMessage}</p>
  }
  return (
    <div className="space-y-1">
      {run.stdout && (
        <pre className="text-secondary whitespace-pre-wrap wrap-break-word">{run.stdout}</pre>
      )}
      {run.stderr && (
        <pre className="text-danger-text whitespace-pre-wrap wrap-break-word">{run.stderr}</pre>
      )}
      {!run.stdout && !run.stderr && <p className="text-secondary">(no output)</p>}
    </div>
  )
}

function findRuntime(language: string | undefined): RuntimeSpec | undefined {
  if (!language) return undefined
  return RUNTIMES.find((r) => r.language === language.toLowerCase())
}

function messageFromError(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback
}

function describeAskError(err: unknown): string {
  if (err instanceof ApiError && err.status === 429) {
    return "you've hit the daily sensei limit, try again tomorrow."
  }
  if (err instanceof ApiError && err.status === 404) {
    return 'ask-sensei is not available on this deploy.'
  }
  return messageFromError(err, 'unknown error')
}

function describeApiError(err: ApiError): string {
  if (err.status === 401) return 'Your session ended. Sign in again to run code.'
  switch (err.message) {
    case 'rate_limited':
      return 'You are running code too quickly. Wait a moment and try again.'
    case 'quota_exceeded':
      return 'The playground is recovering. Please try again later today.'
    case 'turnstile_required':
      return 'Bot check is still loading. Refresh the page and try again.'
    case 'turnstile_failed':
      return 'Bot check failed. Refresh the page and try again.'
    case 'invalid_language':
      return 'That language is not available in the playground.'
    case 'code_too_large':
      return 'Code is too large. Keep it under 16 KB.'
    case 'sandbox_unavailable':
      return 'The sandbox is not answering, so your code did not run. Try again in a moment.'
    case 'sandbox_timeout':
      return 'The run took too long, or the sandbox is busy. Check for slow code, then try again.'
    case 'Not found':
      return 'The playground is currently offline.'
    default:
      return err.message || 'Run failed.'
  }
}
