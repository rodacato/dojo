import { StrictMode, useEffect } from 'react'
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useEvaluationStream } from './useEvaluationStream'
import type { EvaluationResult, ExecutionResult } from './useEvaluationStream'

const navigateMock = vi.fn()
vi.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock,
}))

interface SentFrame {
  type: string
  attemptId?: string
}

class FakeWebSocket {
  static readonly instances: FakeWebSocket[] = []
  static last(): FakeWebSocket {
    const ws = FakeWebSocket.instances.at(-1)
    if (!ws) throw new Error('no WebSocket was constructed')
    return ws
  }

  url: string
  sent: SentFrame[] = []
  closed = false
  onmessage: ((event: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null

  constructor(url: string) {
    this.url = url
    FakeWebSocket.instances.push(this)
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data) as SentFrame)
  }

  close(): void {
    this.closed = true
  }

  emit(message: unknown): void {
    this.onmessage?.({ data: JSON.stringify(message) })
  }
}

const passingResult: EvaluationResult = {
  verdict: 'passed',
  analysis: 'Clean solution.',
  topicsToReview: ['recursion'],
  followUpQuestion: 'What is the base case?',
  isFinalEvaluation: false,
}

const finalResult: EvaluationResult = {
  ...passingResult,
  isFinalEvaluation: true,
}

const execResult: ExecutionResult = {
  stdout: '42\n',
  stderr: '',
  exitCode: 0,
  timedOut: false,
      outputExceeded: false,
      runTimeoutMs: 3000,
  executionTimeMs: 12,
}

const SESSION = 'sess-123'

function setup() {
  return renderHook(() => useEvaluationStream(SESSION))
}

const fetchMock = vi.fn()

function ticketResponse(status = 200): Response {
  return new Response(JSON.stringify(status === 200 ? { ticket: 'tkt-1' } : { error: 'boom' }), { status })
}

async function connectSocket(result: { current: ReturnType<typeof useEvaluationStream> }): Promise<void> {
  act(() => result.current.connect())
  await act(() => vi.waitFor(() => FakeWebSocket.last()))
}

describe('useEvaluationStream', () => {
  beforeEach(() => {
    FakeWebSocket.instances.length = 0
    navigateMock.mockClear()
    localStorage.clear()
    vi.stubGlobal('WebSocket', FakeWebSocket as unknown as typeof WebSocket)
    fetchMock.mockReset().mockImplementation(async () => ticketResponse())
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('asks for a ticket with the bearer token, then opens the socket with the ticket only', async () => {
    localStorage.setItem('dojo_token', 'jwt-abc')
    const { result } = setup()

    expect(result.current.state).toEqual({ status: 'idle' })

    await connectSocket(result)

    expect(result.current.state).toEqual({ status: 'connecting' })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toContain(`/sessions/${SESSION}/ws-ticket`)
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer jwt-abc')
    expect(FakeWebSocket.last().url).toContain(`/ws/sessions/${SESSION}?ticket=tkt-1`)
    expect(FakeWebSocket.last().url).not.toContain('jwt-abc')
  })

  it('surfaces an error and opens no socket when the ticket request fails', async () => {
    fetchMock.mockImplementation(async () => ticketResponse(500))
    const { result } = setup()

    act(() => result.current.connect())

    await vi.waitFor(() => expect(result.current.state).toMatchObject({ status: 'error', code: 'WS_ERROR' }))
    expect(FakeWebSocket.instances).toHaveLength(0)
  })

  it('moves to ready on a ready message', async () => {
    const { result } = setup()
    await connectSocket(result)

    act(() => FakeWebSocket.last().emit({ type: 'ready' }))

    expect(result.current.state).toEqual({ status: 'ready' })
  })

  it('moves to executing on an executing message', async () => {
    const { result } = setup()
    await connectSocket(result)

    act(() => FakeWebSocket.last().emit({ type: 'executing' }))

    expect(result.current.state).toEqual({ status: 'executing' })
  })

  it('accumulates streamed token chunks into a single tokens string', async () => {
    const { result } = setup()
    await connectSocket(result)
    const ws = FakeWebSocket.last()

    act(() => ws.emit({ type: 'token', content: 'Looks ' }))
    act(() => ws.emit({ type: 'token', content: 'good' }))

    expect(result.current.state).toMatchObject({
      status: 'streaming',
      tokens: 'Looks good',
    })
  })

  it('carries the execution result through to the streaming state', async () => {
    const { result } = setup()
    await connectSocket(result)
    const ws = FakeWebSocket.last()

    act(() => ws.emit({ type: 'execution_result', result: execResult }))
    expect(result.current.state).toEqual({
      status: 'execution_done',
      executionResult: execResult,
    })

    act(() => ws.emit({ type: 'token', content: 'hi' }))
    expect(result.current.state).toMatchObject({
      status: 'streaming',
      tokens: 'hi',
      executionResult: execResult,
    })
  })

  it('reaches complete carrying the evaluation result and accumulated tokens', async () => {
    const { result } = setup()
    await connectSocket(result)
    const ws = FakeWebSocket.last()

    act(() => ws.emit({ type: 'token', content: 'verdict: ' }))
    act(() => ws.emit({ type: 'evaluation', result: passingResult }))
    act(() => ws.emit({ type: 'complete' }))

    expect(result.current.state).toMatchObject({
      status: 'complete',
      result: passingResult,
      tokens: 'verdict: ',
    })
  })

  it('completes from a batched evaluation+complete via the stored latest result', async () => {
    const { result } = setup()
    await connectSocket(result)
    const ws = FakeWebSocket.last()

    // The hook stashes the evaluation result in a ref so a complete frame that
    // lands before React flushes the evaluation state still resolves.
    act(() => {
      ws.emit({ type: 'evaluation', result: passingResult })
      ws.emit({ type: 'complete' })
    })

    expect(result.current.state).toMatchObject({
      status: 'complete',
      result: passingResult,
    })
  })

  it('stays on the screen after a completion, final or not (D60)', async () => {
    vi.useFakeTimers()
    const { result } = setup()
    await connectSocket(result)
    const ws = FakeWebSocket.last()

    act(() => ws.emit({ type: 'evaluation', result: passingResult }))
    act(() => ws.emit({ type: 'complete' }))
    act(() => ws.emit({ type: 'evaluation', result: finalResult }))
    act(() => ws.emit({ type: 'complete' }))
    act(() => vi.advanceTimersByTime(5000))

    expect(navigateMock).not.toHaveBeenCalled()
    expect(result.current.state).toMatchObject({ status: 'complete', result: finalResult })
  })

  it('surfaces an error message from the server', async () => {
    const { result } = setup()
    await connectSocket(result)

    act(() =>
      FakeWebSocket.last().emit({
        type: 'error',
        code: 'LLM_STREAM_ERROR',
      }),
    )

    expect(result.current.state).toEqual({
      status: 'error',
      code: 'LLM_STREAM_ERROR',
      message: 'The model stopped before it finished. Your answer is saved.',
      tokens: '',
    })
  })

  it('surfaces a transport error from ws.onerror', async () => {
    const { result } = setup()
    await connectSocket(result)

    act(() => FakeWebSocket.last().onerror?.())

    expect(result.current.state).toEqual({
      status: 'error',
      code: 'WS_ERROR',
      message: 'Connection error',
      tokens: '',
    })
  })

  it('treats an unexpected close as an error', async () => {
    const { result } = setup()
    await connectSocket(result)
    act(() => FakeWebSocket.last().emit({ type: 'ready' }))

    act(() => FakeWebSocket.last().onclose?.({ code: 1006 }))

    expect(result.current.state).toEqual({
      status: 'error',
      code: 'WS_CLOSED_1006',
      message: 'Connection lost before the evaluation finished. You can reconnect.',
      tokens: '',
    })
  })

  it('keeps what the sensei had written when the stream fails', async () => {
    const { result } = setup()
    await connectSocket(result)
    act(() => FakeWebSocket.last().emit({ type: 'token', content: 'Half a thou' }))

    act(() => FakeWebSocket.last().emit({ type: 'error', code: 'LLM_STREAM_ERROR' }))

    expect(result.current.state).toMatchObject({ status: 'error', tokens: 'Half a thou' })
  })

  it('keeps what the sensei had written when the connection drops', async () => {
    const { result } = setup()
    await connectSocket(result)
    act(() => FakeWebSocket.last().emit({ type: 'token', content: 'Half a thou' }))

    act(() => FakeWebSocket.last().onclose?.({ code: 1006 }))

    expect(result.current.state).toMatchObject({ status: 'error', tokens: 'Half a thou' })
  })

  it('leaves a completed state untouched on a clean close', async () => {
    const { result } = setup()
    await connectSocket(result)
    const ws = FakeWebSocket.last()
    act(() => ws.emit({ type: 'evaluation', result: passingResult }))
    act(() => ws.emit({ type: 'complete' }))

    act(() => ws.onclose?.({ code: 1000 }))

    expect(result.current.state).toMatchObject({ status: 'complete' })
  })

  it('treats a refused ticket (close 4401) as a dropped connection, not a sign-out', async () => {
    localStorage.setItem('dojo_token', 'jwt-abc')
    const { result } = setup()
    await connectSocket(result)

    act(() => FakeWebSocket.last().onclose?.({ code: 4401 }))

    expect(localStorage.getItem('dojo_token')).toBe('jwt-abc')
    expect(result.current.state).toMatchObject({ status: 'error', code: 'WS_CLOSED_4401' })
  })

  it('sends a submit frame and resets to empty streaming', async () => {
    const { result } = setup()
    await connectSocket(result)
    const ws = FakeWebSocket.last()
    act(() => ws.emit({ type: 'execution_result', result: execResult }))

    act(() => result.current.submit('attempt-9'))

    expect(ws.sent).toContainEqual({ type: 'submit', attemptId: 'attempt-9' })
    expect(result.current.state).toEqual({ status: 'streaming', tokens: '' })
  })

  it('sends a reconnect frame and resets to empty streaming', async () => {
    const { result } = setup()
    await connectSocket(result)
    const ws = FakeWebSocket.last()

    act(() => result.current.reconnect('attempt-9'))

    expect(ws.sent).toContainEqual({ type: 'reconnect', attemptId: 'attempt-9' })
    expect(result.current.state).toEqual({ status: 'streaming', tokens: '' })
  })

  it('closes the socket on unmount', async () => {
    const { result, unmount } = setup()
    await connectSocket(result)
    const ws = FakeWebSocket.last()
    expect(ws.closed).toBe(false)

    unmount()

    expect(ws.closed).toBe(true)
  })

  it('keeps one socket when StrictMode mounts the page twice', async () => {
    const { result } = renderHook(
      () => {
        const stream = useEvaluationStream(SESSION)
        const { connect } = stream
        useEffect(() => connect(), [connect])
        return stream
      },
      { wrapper: StrictMode },
    )
    await act(() => vi.waitFor(() => FakeWebSocket.last()))
    await act(async () => {})

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(FakeWebSocket.instances).toHaveLength(1)
    act(() => FakeWebSocket.last().emit({ type: 'ready' }))
    expect(result.current.state).toEqual({ status: 'ready' })
  })

  it('ignores the old socket after connecting again', async () => {
    const { result } = setup()
    await connectSocket(result)
    const old = FakeWebSocket.last()
    act(() => result.current.connect())
    await act(() => vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2)))

    expect(old.closed).toBe(true)
    act(() => old.emit({ type: 'ready' }))
    act(() => old.onclose?.({ code: 1006 }))
    expect(result.current.state).toEqual({ status: 'connecting' })

    act(() => FakeWebSocket.last().emit({ type: 'ready' }))
    expect(result.current.state).toEqual({ status: 'ready' })
  })
})
