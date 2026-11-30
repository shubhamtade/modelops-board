import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Brain, ChevronDown, Check, Cpu, MessageSquarePlus, Pencil, Send, Settings as Cog, Sparkles, Trash2, TriangleAlert, Menu, X } from 'lucide-react'
import * as ai from '../api/ai'
import { useToast } from '../components/Toasts'
import ConfirmDialog from '../components/ConfirmDialog'
import Markdown from '../components/Markdown'
import AgentAvatar from '../components/AgentAvatar'
import { errMsg, relTime, timeTitle } from '../lib/format'

const SUGGESTIONS = [
  'Which models are unhealthy right now and why?',
  'Compare the last deployment of sentiment-api',
  'How do I onboard a new FastAPI model?',
  'Explain the alert engine design',
]

function SpecialistCard({ m }) {
  const [open, setOpen] = useState(false)
  const del = Array.isArray(m.delegations) ? m.delegations[0] : null
  const task = m.task || del?.task
  return (
    <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }} className="ml-11 max-w-[85%] overflow-hidden rounded-xl border border-slate-200 bg-white/80 backdrop-blur dark:border-slate-700/70 dark:bg-slate-900/60">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left">
        <AgentAvatar agentKey={m.agent_key} name={m.agent_name} size={24} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100">{m.agent_name || m.agent_key}<span className="badge bg-slate-500/15 text-[10px] text-slate-500">specialist</span></span>
          {task && <span className="block truncate text-xs text-slate-500">Delegated: {task}</span>}
        </span>
        <ChevronDown size={16} className={`text-slate-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: 'easeOut' }} className="overflow-hidden">
            <div className="space-y-2 border-t border-slate-200 px-3 py-3 dark:border-slate-700/70">
              {task && <div className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"><b>Task:</b> {task}</div>}
              <Markdown>{m.content}</Markdown>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

function Bubble({ m, memories }) {
  if (m.role === 'specialist') return <SpecialistCard m={m} />
  if (m.role === 'user') {
    return (
      <motion.div className="flex justify-end" initial={String(m.id).startsWith('tmp-') ? { opacity: 0, y: 12, scale: 0.97 } : false} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.22, ease: 'easeOut' }}>
        <div className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-gradient-to-br from-indigo-500 to-indigo-600 px-4 py-2.5 text-sm text-white shadow-md shadow-indigo-600/20" title={timeTitle(m.created_at)}>{m.content}</div>
      </motion.div>
    )
  }
  const isErr = (m.content || '').startsWith('⚠️ LLM error')
  return (
    <motion.div className="flex gap-3" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: 'easeOut' }}>
      <AgentAvatar agentKey={m.agent_key || 'senior_dev'} name={m.agent_name || 'Arjun'} />
      <div className="min-w-0 max-w-[85%]">
        <div className="mb-1 flex items-center gap-2 text-xs text-slate-500"><b className="text-slate-700 dark:text-slate-200">{m.agent_name || 'Arjun'}</b><span title={timeTitle(m.created_at)}>{m.created_at ? relTime(m.created_at) : ''}</span></div>
        {isErr ? (
          <div className="rounded-2xl rounded-tl-md border border-amber-500/40 bg-amber-500/10 px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-medium text-amber-500"><TriangleAlert size={16} />The AI model returned an error</div>
            <div className="mt-1 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">{m.content.replace(/^⚠️\s*/, '')}</div>
            <Link to="/settings?tab=ai" className="btn btn-sm mt-2"><Cog size={12} />Open AI settings</Link>
          </div>
        ) : (
          <div className="rounded-2xl rounded-tl-md border border-slate-200 bg-white/90 px-4 py-2.5 shadow-sm backdrop-blur dark:border-slate-700/70 dark:bg-slate-900/70"><Markdown>{m.content}</Markdown></div>
        )}
        {memories?.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {memories.map((x, i) => (
              <span key={i} title={x.content} className="inline-flex max-w-xs items-center gap-1 truncate rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[11px] text-violet-500">
                <Brain size={11} className="shrink-0" />Memory updated: {x.agent_key}
              </span>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  )
}

function Thinking({ agents }) {
  const lead = agents.find((a) => a.is_lead) || agents[0]
  const specs = agents.filter((a) => a.key !== lead?.key)
  const leadName = (lead?.name || 'Arjun').split(/[ (·]/)[0]
  const phrases = useMemo(() => {
    const first = (a) => (a.name || a.key).split(/[ (·]/)[0]
    const list = [`${leadName} is reading your question`]
    if (specs.length) {
      list.push(`${leadName} is consulting ${specs.slice(0, 2).map(first).join(', ')}…`)
      specs.forEach((a) => list.push(`${first(a)} is analysing…`))
    }
    list.push(`${leadName} is putting the answer together`)
    return list
  }, [leadName, specs])
  const [i, setI] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setI((x) => x + 1), 2400)
    return () => clearInterval(id)
  }, [])
  const phrase = phrases[i % phrases.length]
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-4 rounded-2xl border border-indigo-500/20 bg-indigo-500/5 px-4 py-3">
      <div className="flex -space-x-2">
        {agents.map((a, idx) => (
          <span key={a.key} className="animate-dotbounce rounded-full ring-2 ring-white dark:ring-slate-950" style={{ animationDelay: `${idx * 0.14}s` }}>
            <AgentAvatar agentKey={a.key} name={a.name} size={28} />
          </span>
        ))}
      </div>
      <div className="min-w-0">
        <div className="relative h-5 overflow-hidden text-sm font-medium text-slate-700 dark:text-slate-200">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={phrase} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }} className="truncate">{phrase}</motion.div>
          </AnimatePresence>
        </div>
        <div className="text-xs text-slate-500">This can take up to 90 s</div>
      </div>
    </motion.div>
  )
}

export default function AiChat() {
  const toast = useToast()
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()
  const sid = sp.get('s')
  const [sessions, setSessions] = useState([])
  const [messages, setMessages] = useState([])
  const [memMap, setMemMap] = useState({}) // message id -> memories_added
  const [agents, setAgents] = useState([])
  const [llm, setLlm] = useState(null)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [loadingMsgs, setLoadingMsgs] = useState(false)
  const [editing, setEditing] = useState(null)
  const [editVal, setEditVal] = useState('')
  const [delSess, setDelSess] = useState(null)
  const [listOpen, setListOpen] = useState(false)
  const endRef = useRef(null)
  const sendingFor = useRef(null)

  const loadSessions = useCallback(() => ai.listSessions().then(setSessions).catch(() => {}), [])
  useEffect(() => {
    loadSessions()
    ai.listAgents().then(setAgents).catch(() => {})
    ai.getLlm().then(setLlm).catch(() => {})
  }, [loadSessions])

  useEffect(() => {
    if (!sid) { setMessages([]); return }
    if (sendingFor.current === sid) return
    setLoadingMsgs(true)
    ai.listMessages(sid).then(setMessages).catch((e) => toast.error(errMsg(e))).finally(() => setLoadingMsgs(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid])

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [messages, sending])

  const newChat = () => { setSp({}); setMessages([]); setInput(''); setListOpen(false) }

  const send = async (text) => {
    const content = (text ?? input).trim()
    if (!content || sending) return
    setInput('')
    setSending(true)
    let id = sid
    try {
      if (!id) {
        const s = await ai.createSession()
        id = s.id
        sendingFor.current = id
        setSp({ s: id }, { replace: true })
        setSessions((l) => [s, ...l])
      }
      sendingFor.current = id
      setMessages((l) => [...l, { id: 'tmp-' + Date.now(), role: 'user', content, created_at: new Date().toISOString() }])
      const res = await ai.sendMessage(id, content)
      const fresh = await ai.listMessages(id)
      setMessages(fresh)
      const added = res.memories_added || []
      if (res.assistant_message?.id) setMemMap((m) => ({ ...m, [res.assistant_message.id]: added }))
      added.forEach((x) => toast.push(`🧠 Memory updated: ${x.agent_key}`, { type: 'info', detail: x.content }))
    } catch (ex) {
      toast.error(errMsg(ex, 'Request failed'))
      setMessages((l) => [...l, { id: 'err-' + Date.now(), role: 'assistant', agent_key: 'senior_dev', agent_name: 'Arjun', content: `⚠️ LLM error: ${errMsg(ex, 'request failed or timed out')}` }])
    } finally {
      sendingFor.current = null
      setSending(false)
      loadSessions()
    }
  }

  const saveRename = async () => {
    const t = editVal.trim()
    if (t) { try { await ai.renameSession(editing, t); loadSessions() } catch (ex) { toast.error(errMsg(ex)) } }
    setEditing(null)
  }
  const removeSession = async () => {
    try { await ai.deleteSession(delSess.id); if (delSess.id === sid) newChat(); loadSessions() } catch (ex) { toast.error(errMsg(ex)) }
    setDelSess(null)
  }

  const teamAvatars = useMemo(() => (agents.length ? agents : [{ key: 'senior_dev', name: 'Arjun', is_lead: true }]), [agents])
  const lead = agents.find((a) => a.is_lead)

  const list = (
    <div className="flex h-full flex-col">
      <div className="p-3"><button className="btn btn-primary w-full" onClick={newChat}><MessageSquarePlus size={15} />New chat</button></div>
      <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
        {sessions.map((s) => (
          <div key={s.id} className={`group flex items-center gap-1 rounded-lg px-2 py-2 text-sm ${s.id === sid ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300' : 'text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/60'}`}>
            {editing === s.id ? (
              <>
                <input autoFocus className="input !py-0.5" value={editVal} onChange={(e) => setEditVal(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveRename(); if (e.key === 'Escape') setEditing(null) }} />
                <button onClick={saveRename} className="text-emerald-500"><Check size={14} /></button>
              </>
            ) : (
              <>
                <button className="min-w-0 flex-1 text-left" onClick={() => { setSp({ s: s.id }); setListOpen(false) }}>
                  <span className="block truncate font-medium">{s.title || 'New chat'}</span>
                  <span className="block text-[11px] text-slate-400" title={timeTitle(s.updated_at)}>{s.message_count ?? 0} msgs · {relTime(s.updated_at)}</span>
                </button>
                <span className="hidden shrink-0 gap-0.5 group-hover:flex">
                  <button title="Rename" className="rounded p-1 hover:bg-slate-300/50 dark:hover:bg-slate-700" onClick={() => { setEditing(s.id); setEditVal(s.title || '') }}><Pencil size={12} /></button>
                  <button title="Delete" className="rounded p-1 text-red-500 hover:bg-slate-300/50 dark:hover:bg-slate-700" onClick={() => setDelSess(s)}><Trash2 size={12} /></button>
                </span>
              </>
            )}
          </div>
        ))}
        {sessions.length === 0 && <div className="px-3 py-6 text-center text-xs text-slate-400">No conversations yet</div>}
      </div>
    </div>
  )

  return (
    <div className="flex h-full">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white/50 dark:border-slate-800 dark:bg-slate-900/30 md:block">{list}</aside>
      {listOpen && (
        <div className="fixed inset-0 z-30 md:hidden">
          <div className="absolute inset-0 bg-slate-950/50" onClick={() => setListOpen(false)} />
          <div className="absolute left-0 top-12 h-[calc(100%-3rem)] w-72 bg-white dark:bg-slate-900">{list}</div>
        </div>
      )}

      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
          <button className="rounded p-1 md:hidden" onClick={() => setListOpen((o) => !o)}>{listOpen ? <X size={18} /> : <Menu size={18} />}</button>
          <AgentAvatar agentKey="senior_dev" name="Arjun" size={34} />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">{lead?.name || 'Arjun · Senior Developer'}</div>
            <div className="truncate text-xs text-slate-500">{lead?.description || 'Tech lead with 5 specialists on call'}</div>
          </div>
          <Link to="/settings?tab=ai" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800" title="AI settings">
            <Cpu size={13} />{llm ? `${llm.provider} · ${llm.model || 'no model'}` : 'LLM'}<Cog size={12} className="opacity-60" />
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-5">
          <div className="mx-auto max-w-3xl space-y-4">
            {!sid && messages.length === 0 && !sending && (
              <div className="flex flex-col items-center py-10 text-center">
                <span className="mb-4 animate-float rounded-2xl bg-gradient-to-br from-indigo-500/20 to-violet-500/20 p-4 text-indigo-500"><Sparkles size={30} /></span>
                <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Ask the AI Team</h2>
                <p className="mt-1 max-w-md text-sm text-slate-500">Arjun knows the whole ModelOps Board project and live fleet data. He delegates to specialists and remembers what matters.</p>
                <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((s, i) => (
                    <motion.button key={s} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.07 }} whileHover={{ y: -2 }} onClick={() => send(s)} className="card p-3 text-left text-sm text-slate-700 transition hover:border-indigo-500/60 hover:bg-indigo-500/5 dark:text-slate-200">{s}</motion.button>
                  ))}
                </div>
                <button onClick={() => nav('/ai/team')} className="mt-5 text-xs text-indigo-500 hover:underline">Meet the team</button>
              </div>
            )}
            {loadingMsgs && <div className="text-center text-sm text-slate-400">Loading conversation…</div>}
            {messages.map((m) => <Bubble key={m.id} m={m} memories={memMap[m.id]} />)}
            <AnimatePresence>{sending && <Thinking key="thinking" agents={teamAvatars} />}</AnimatePresence>
            <div ref={endRef} />
          </div>
        </div>

        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <form className="mx-auto flex max-w-3xl items-end gap-2" onSubmit={(e) => { e.preventDefault(); send() }}>
            <textarea
              className="input max-h-40 min-h-[42px] resize-none"
              rows={1}
              placeholder="Ask Arjun about models, incidents, deployments, the codebase…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
              disabled={sending}
            />
            <button className="btn btn-primary h-[42px]" disabled={sending || !input.trim()}><Send size={15} /></button>
          </form>
          <div className="mx-auto mt-1 max-w-3xl text-[11px] text-slate-400">Enter to send · Shift+Enter for newline</div>
        </div>
      </section>

      <ConfirmDialog open={!!delSess} danger title="Delete conversation" message={`Delete "${delSess?.title || 'this chat'}" and all its messages?`} confirmLabel="Delete" onConfirm={removeSession} onCancel={() => setDelSess(null)} />
    </div>
  )
}
