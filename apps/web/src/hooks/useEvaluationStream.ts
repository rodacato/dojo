import { useEffect, useRef, useState, useCallback } from 'react'
import { WS_URL } from '../lib/config'
import { api } from '../lib/api'
import type {
  EvaluationClientMessage,
  EvaluationErrorCode,
  EvaluationResultDTO,
  EvaluationServerMessage,
  ExecutionResultDTO,
} from '@dojo/shared'

export type EvaluationResult = EvaluationResultDTO
export type ExecutionResult = ExecutionResultDTO

const ERROR_MESSAGES: Record<EvaluationErrorCode, string> = {
  LLM_STREAM_ERROR: 'The model stopped before it finished. Your answer is saved.',
  ATTEMPT_NOT_FOUND: 'This attempt is no longer available.',
  SESSION_NOT_FOUND: 'This kata session no longer exists.',
  ATTEMPT_LIMIT_REACHED: 'This kata has used all its attempts.',
  INVALID_MESSAGE: 'Something broke on our side.',
  INTERNAL_ERROR: 'Something broke on our side.',
}

export type EvalStreamState =
  | { status: 'idle' }
  | { status: 'connecting' }
  | { status: 'ready' }
  | { status: 'executing' }
  | { status: 'execution_done'; executionResult: ExecutionResult }
  | { status: 'streaming'; tokens: string; executionResult?: ExecutionResult }
  | { status: 'evaluation'; result: EvaluationResult; tokens: string; executionResult?: ExecutionResult }
  | { status: 'complete'; result: EvaluationResult; tokens: string; executionResult?: ExecutionResult }
  | { status: 'error'; code: string; message: string; tokens: string }

function partialTokens(state: EvalStreamState): string {
  return 'tokens' in state ? state.tokens : ''
}

export function useEvaluationStream(sessionId: string) {
  const [state, setState] = useState<EvalStreamState>({ status: 'idle' })
  const wsRef = useRef<WebSocket | null>(null)
  const latestResult = useRef<EvaluationResult | null>(null)
  const latestExecResult = useRef<ExecutionResult | undefined>(undefined)

  // Only the newest connection may touch the state: StrictMode and a reconnect both leave an older one behind.
  const connection = useRef(0)

  const closeSocket = useCallback(() => {
    connection.current += 1
    const ws = wsRef.current
    wsRef.current = null
    ws?.close()
  }, [])

  const openSocket = useCallback((ticket: string) => {
    const ws = new WebSocket(`${WS_URL}/ws/sessions/${sessionId}?ticket=${encodeURIComponent(ticket)}`)
    wsRef.current = ws

    ws.onmessage = (event) => {
      if (wsRef.current !== ws) return
      const msg = JSON.parse(event.data as string) as EvaluationServerMessage

      switch (msg.type) {
        case 'ready':
          setState({ status: 'ready' })
          break

        case 'executing':
          setState({ status: 'executing' })
          break

        case 'execution_result':
          latestExecResult.current = msg.result
          setState({ status: 'execution_done', executionResult: msg.result })
          break

        case 'token':
          setState((prev) => ({
            status: 'streaming',
            tokens: (prev.status === 'streaming' ? prev.tokens : '') + msg.content,
            executionResult: latestExecResult.current,
          }))
          break

        case 'evaluation':
          // Store result for complete handler — React may batch these updates
          latestResult.current = msg.result
          setState((prev) => ({
            status: 'evaluation',
            result: msg.result,
            tokens: 'tokens' in prev ? prev.tokens : '',
            executionResult: latestExecResult.current,
          }))
          break

        case 'complete':
          setState((prev) => {
            const result = prev.status === 'evaluation' ? prev.result : latestResult.current
            if (!result) return prev
            return {
              status: 'complete',
              result,
              tokens: 'tokens' in prev ? prev.tokens : '',
              executionResult: latestExecResult.current,
            }
          })
          break

        case 'error':
          setState((prev) => ({
            status: 'error',
            code: msg.code,
            message: ERROR_MESSAGES[msg.code],
            tokens: partialTokens(prev),
          }))
          break
      }
    }

    ws.onerror = () => {
      if (wsRef.current !== ws) return
      setState((prev) => ({
        status: 'error',
        code: 'WS_ERROR',
        message: 'Connection error',
        tokens: partialTokens(prev),
      }))
    }
    ws.onclose = (e) => {
      // 1000 is a clean close initiated by either peer after we're done (complete/error).
      // Anything else while we still expected tokens is an unexpected drop — surface it.
      if (e.code === 1000 || wsRef.current !== ws) return
      setState((prev) => {
        if (prev.status === 'complete' || prev.status === 'error') return prev
        return {
          status: 'error',
          code: `WS_CLOSED_${e.code}`,
          message: 'Connection lost before the evaluation finished. You can reconnect.',
          tokens: partialTokens(prev),
        }
      })
    }
  }, [sessionId])

  // An expired sign-in surfaces here, as a 401 on the ticket that request() already handles.
  const connect = useCallback(() => {
    closeSocket()
    const current = connection.current
    setState({ status: 'connecting' })
    api.getWsTicket(sessionId).then(
      ({ ticket }) => {
        if (connection.current === current) openSocket(ticket)
      },
      () => {
        if (connection.current !== current) return
        setState({
          status: 'error',
          code: 'WS_ERROR',
          message: 'Could not open the connection. You can reconnect.',
          tokens: '',
        })
      },
    )
  }, [sessionId, openSocket, closeSocket])

  const sendMessage = useCallback((message: EvaluationClientMessage) => {
    wsRef.current?.send(JSON.stringify(message))
  }, [])

  const submit = useCallback((attemptId: string) => {
    sendMessage({ type: 'submit', attemptId })
    latestExecResult.current = undefined
    setState({ status: 'streaming', tokens: '' })
  }, [sendMessage])

  const reconnect = useCallback(
    (attemptId: string) => {
      sendMessage({ type: 'reconnect', attemptId })
      setState({ status: 'streaming', tokens: '' })
    },
    [sendMessage],
  )

  useEffect(() => closeSocket, [closeSocket])

  return { state, connect, submit, reconnect }
}
