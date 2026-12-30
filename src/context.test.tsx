import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { InlineChat } from './components/InlineChat'
import { EmbeddedChat } from './components/EmbeddedChat'
import { FloatingChat } from './components/FloatingChat'
import { useOrdifyChat } from './hooks/useOrdifyChat'
import { useOrdifyConfig } from './hooks/useOrdifyConfig'
import './standalone'

const base = {
  agentId: 'agent', publishableKey: 'pk_live_test', sessionId: 's1',
  quickQuestions: ['Ask me'], initialContext: 'old'
}
const requests: { message: string; context?: string; sessionId: string }[] = []
let fail = false

beforeEach(() => {
  requests.length = 0
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  fail = false
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: { body: string }) => {
    if (url.endsWith('/sessions')) return Response.json({ id: 's1' })
    if (url.endsWith('/with-messages')) return Response.json({ session: { id: 's1' }, messages: [] })
    requests.push(JSON.parse(init.body))
    if (fail) throw new Error('offline')
    return new Response('data: {"type":"stream","text":"Reply","sessionId":"s1"}\n\n')
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function typeMessage() {
  const input = screen.getByRole('textbox')
  fireEvent.change(input, { target: { value: 'Typed' } })
  fireEvent.keyDown(input, { key: 'Enter' })
}

for (const Chat of [InlineChat, EmbeddedChat, FloatingChat]) {
  const Widget = ({ page }: { page: string }) => {
    const config = useOrdifyConfig({ ...base, sessionId: undefined, initialContext: page })
    const chat = useOrdifyChat(config)
    return <Chat config={config} chat={chat} />
  }

  it.each(['Typed', 'Ask me'])(Chat.name + ' sends current context with %s', async message => {
    const view = render(<Widget page="old" />)
    if (Chat === FloatingChat) fireEvent.click(screen.getByLabelText('Open chat'))
    view.rerender(<Widget page="new" />)
    expect(fetch).not.toHaveBeenCalled()
    expect(requests).toHaveLength(0)
    const question = screen.getByText('Ask me')
    if (message === 'Typed') typeMessage()
    else fireEvent.click(question)
    await screen.findByText('Reply')
    expect(requests).toMatchObject([{ message, context: 'new', sessionId: 's1' }])
    expect(screen.queryByText('new')).toBeNull()
  })
}

it('retries failed context and consumes it once per change', async () => {
  const { result, rerender } = renderHook((initialContext: string) =>
    useOrdifyChat({ ...base, initialContext }), { initialProps: 'one' })
  await act(async () => {})
  const send = () => act(async () => { await result.current.sendMessage('hello') })
  fail = true
  await send()
  fail = false
  await send()
  await send()
  rerender('two')
  await send()
  await send()
  expect(requests.map(r => r.context)).toEqual(['one', 'one', undefined, 'two', undefined])
})

it('updates standalone context without losing chat history or priming again', async () => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const mount = () => window.OrdifyChatWidget.mount(container, { ...base, mode: 'embedded' })
  let widget!: ReturnType<typeof mount>
  await act(async () => { widget = mount() })
  fireEvent.click(screen.getByText('Ask me'))
  await screen.findByText('Reply')
  await waitFor(() => expect((screen.getByRole('textbox') as HTMLTextAreaElement).disabled).toBe(false))
  expect(widget).toBeDefined()
  await act(async () => { widget?.updateContext('next') })
  expect(screen.getByText('Reply')).toBeTruthy()
  typeMessage()
  await waitFor(() => expect(screen.getAllByText('Reply')).toHaveLength(2))
  expect(requests.map(r => [r.sessionId, r.context])).toEqual([['s1', 'old'], ['s1', 'next']])
  container.remove()
})

it('does not prime an active chat on late context changes', async () => {
  const { result, rerender } = renderHook((initialContext?: string) =>
    useOrdifyChat({ ...base, quickQuestions: [], initialContext }))
  await act(async () => {})
  await act(async () => { await result.current.sendMessage('first') })
  rerender('late')
  expect(requests).toHaveLength(1)
  await act(async () => { await result.current.sendMessage('next') })
  expect(requests.map(r => [r.message, r.context])).toEqual([['first', undefined], ['next', 'late']])
})

it('primes a new session only once under StrictMode without quick questions', async () => {
  const { result } = renderHook(() =>
    useOrdifyChat({ ...base, sessionId: undefined, quickQuestions: [] }), { wrapper: StrictMode })
  await waitFor(() => expect(result.current.isLoading).toBe(false))
  await act(async () => { await result.current.sendMessage('next') })
  expect(requests.map(r => [r.message, r.context])).toEqual([['Hi', 'old'], ['next', undefined]])
})

it('keeps the latest navigation pending while the previous request completes', async () => {
  const { result, rerender } = renderHook((initialContext: string) =>
    useOrdifyChat({ ...base, initialContext }), { initialProps: 'one' })
  await act(async () => {})
  let finish!: () => void
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      finish = () => {
        controller.enqueue(new TextEncoder().encode('data: {"type":"stream","text":"Reply"}\n\n'))
        controller.close()
      }
    }
  })
  vi.mocked(fetch).mockResolvedValueOnce(new Response(stream))
  let sending!: Promise<void>
  act(() => { sending = result.current.sendMessage('first') })
  rerender('two')
  rerender('three')
  await act(async () => {
    finish()
    await sending
  })
  await act(async () => { await result.current.sendMessage('next') })
  expect(requests).toMatchObject([{ message: 'next', context: 'three', sessionId: 's1' }])
})

it.each([
  ['terminal error', 'data: {"type":"error_final","text":"Failed","sessionId":"s1"}\n\n'],
  ['partial reply then error', 'data: {"type":"stream","text":"Partial"}\n\ndata: {"type":"error","done":true}'],
  ['empty response', ''],
  ['done without a reply', 'data: [DONE]\n\n']
])('retains context after %s', async (_, body) => {
  const onError = vi.fn()
  const onMessage = vi.fn()
  const { result } = renderHook(() => useOrdifyChat({ ...base, onError, onMessage }))
  await act(async () => {})
  vi.mocked(fetch).mockImplementationOnce(async (_, init) => {
    requests.push(JSON.parse(init?.body as string))
    return new Response(body)
  })
  await act(async () => { await result.current.sendMessage('hello') })
  await act(async () => { await result.current.sendMessage('retry') })
  expect(requests.map(r => r.context)).toEqual(['old', 'old'])
  expect(onError).toHaveBeenCalledOnce()
  expect(onMessage).toHaveBeenCalledOnce()
})

it('returns to an already primed session and resets delivery on navigation', async () => {
  const { result, rerender } = renderHook(
    props => useOrdifyChat({ ...base, ...props }),
    { initialProps: { sessionId: 's1', initialContext: 'old' } }
  )
  for (const initialContext of ['old', 'new']) {
    for (const sessionId of ['s1', 's2', 's1']) {
      rerender({ sessionId, initialContext })
      await act(async () => {})
      await act(async () => { await result.current.sendMessage('hello') })
    }
  }
  expect(requests.map(r => [r.sessionId, r.context])).toEqual([
    ['s1', 'old'], ['s2', 'old'], ['s1', undefined],
    ['s1', 'new'], ['s2', 'new'], ['s1', undefined]
  ])
})

it.each(['manual', 'automatic'])('reuses the session after a failed %s first send', async mode => {
  const onSessionCreated = vi.fn()
  vi.mocked(fetch)
    .mockResolvedValueOnce(Response.json({ id: 's1' }))
    .mockImplementationOnce(async (_, init) => {
      requests.push(JSON.parse(init?.body as string))
      return new Response('data: {"type":"error_final"}\n\n')
    })
  const { result, rerender } = renderHook((initialContext: string) => useOrdifyChat({
    ...base, sessionId: undefined, initialContext, onSessionCreated,
    quickQuestions: mode === 'manual' ? base.quickQuestions : []
  }), { initialProps: 'old' })
  const send = (text: string) => act(async () => { await result.current.sendMessage(text) })
  if (mode === 'manual') await send('first')
  await waitFor(() => expect(result.current.error).toBeTruthy())
  const first = mode === 'manual' ? 'first' : 'Hi'
  const retryContext = mode === 'manual' ? 'new' : 'old'
  rerender(retryContext)
  await send('retry')
  await send('next')
  const urls = vi.mocked(fetch).mock.calls.map(([url]) => String(url))
  expect(urls.filter(url => url.endsWith('/sessions'))).toHaveLength(1)
  expect(urls.some(url => url.endsWith('/with-messages'))).toBe(false)
  expect(onSessionCreated).toHaveBeenCalledOnce()
  expect(result.current.sessionId).toBe('s1')
  expect(result.current.messages.map(m => m.content)).toEqual([first, 'retry', 'Reply', 'next', 'Reply'])
  expect(requests.map(r => [r.sessionId, r.message, r.context])).toEqual([
    ['s1', first, 'old'], ['s1', 'retry', retryContext], ['s1', 'next', undefined]
  ])
})
