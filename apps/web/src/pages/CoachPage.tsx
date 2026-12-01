import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Markdown } from '@gym/ui-core';
import { api, type ChatAction, type ChatReply } from '../api';
import { ChatActionView } from '../components/ChatActionView';
import { useAsync } from '../components/useAsync';

interface Thread { id: string; title: string; updatedAt: string }
interface Msg { id: string; role: 'user' | 'assistant'; content: string; source?: string; refs?: ChatReply['exerciseRefs']; model?: ChatReply['model']; action?: ChatAction | null }

const SOURCE_LABEL: Record<string, string> = { recorded: 'From your plan', ai: 'AI coach', safety: 'Safety guidance' };

/** A schedule proposal the member already answered in chat ("yes" / "undo") shouldn't still offer Apply. */
function answeredLater(action: ChatAction, later: readonly Msg[]): boolean {
  if (action.type === 'agent_actions') {
    const ids = new Set(action.items.filter((a) => a.status === 'proposed').map((a) => a.id));
    return ids.size > 0 && later.some((m) => m.action?.type === 'agent_actions' && m.action.items.some((a) => ids.has(a.id) && a.status !== 'proposed'));
  }
  if (action.type !== 'schedule_change' || action.status !== 'proposed') return false;
  return later.some((m) => m.action?.type === 'schedule_change' && m.action.status !== 'proposed' && m.action.overrideIds.some((id) => action.overrideIds.includes(id)));
}

export function CoachPage() {
  const [params, setParams] = useSearchParams();
  const threads = useAsync(() => api.get<Thread[]>('/api/coach/threads'));
  const suggestions = useAsync(() => api.get<string[]>('/api/coach/suggestions'));
  const [threadId, setThreadId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  // Braces matter: newer browsers return a Promise from scrollIntoView, and React would treat a
  // returned value as the effect's cleanup and crash ("destroy is not a function").
  useEffect(() => {
    end.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [msgs]);

  const open = async (id: string) => {
    setThreadId(id);
    const list = await api.get<{ id: string; role: 'user' | 'assistant'; content: string; meta: { source?: string; action?: ChatAction | null } }[]>(`/api/coach/threads/${id}`);
    setMsgs(list.map((m) => ({ id: m.id, role: m.role, content: m.content, source: m.meta.source, action: m.meta.action ?? null })));
  };

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setError(null);
    setInput('');
    const replyId = `a-${Date.now()}`;
    setMsgs((m) => [...m, { id: `u-${Date.now()}`, role: 'user', content: message }, { id: replyId, role: 'assistant', content: '' }]);
    abort.current = new AbortController();
    const patch = (fn: (m: Msg) => Msg) => setMsgs((all) => all.map((m) => (m.id === replyId ? fn(m) : m)));
    try {
      await api.stream('/api/coach/chat/stream', { threadId, message }, (event) => {
        if (event.type === 'meta') {
          if (typeof event.threadId === 'string') setThreadId(event.threadId);
          patch((m) => ({ ...m, source: String(event.source), action: (event.action as ChatAction | null | undefined) ?? null }));
        } else if (event.type === 'delta') {
          patch((m) => ({ ...m, content: m.content + String(event.text) }));
        } else if (event.type === 'done') {
          const reply = event.reply as ChatReply;
          patch((m) => ({ ...m, content: reply.content, refs: reply.exerciseRefs, model: reply.model, action: reply.action ?? m.action ?? null }));
        } else if (event.type === 'error') {
          setError(String(event.error));
        }
      }, abort.current.signal);
      void threads.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The coach is unavailable right now.');
      setMsgs((all) => all.filter((m) => m.id !== replyId || m.content));
    } finally {
      setBusy(false);
    }
  };

  // Contextual entry points (exercise page, workout screens…) prefill a question.
  useEffect(() => {
    const q = params.get('q');
    if (q) {
      setParams({}, { replace: true });
      void send(q);
    }
  }, []);

  const remove = async (id: string) => {
    await api.del(`/api/coach/threads/${id}`);
    if (id === threadId) {
      setThreadId(null);
      setMsgs([]);
    }
    void threads.reload();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(input);
  };

  return (
    <div className="chat">
      <aside className="card threads" aria-label="Conversations">
        <button className="btn primary" style={{ width: '100%', marginBottom: 8 }} onClick={() => { setThreadId(null); setMsgs([]); }}>New chat</button>
        {(threads.data ?? []).map((t) => (
          <div key={t.id} className="row" style={{ flexWrap: 'nowrap' }}>
            <button className={t.id === threadId ? 'active' : ''} onClick={() => open(t.id)}>{t.title}</button>
            <button className="btn ghost small" aria-label={`Delete ${t.title}`} onClick={() => remove(t.id)}>✕</button>
          </div>
        ))}
        <p className="small" style={{ marginTop: 12 }}><Link className="link" to="/profile">Privacy &amp; chat history</Link></p>
      </aside>
      <section className="card conv">
        <div className="msgs" aria-live="polite">
          {msgs.length === 0 && (
            <div className="coach-empty">
              <p className="eyebrow">AI coach</p>
              <h1>What are we training?</h1>
              <p className="muted">Plan answers come straight from your assigned schedule. Everything else is AI-generated, so check big changes with your trainer.</p>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={m.id} className={`bubble ${m.role}`}>
              {m.role === 'assistant' && m.source && <span className={`tag ${m.source === 'ai' ? 'ai' : m.source === 'recorded' ? 'recorded' : ''}`}>{SOURCE_LABEL[m.source] ?? m.source}</span>}
              {m.role === 'assistant' ? (m.content ? <Markdown text={m.content} /> : <span className="muted">Thinking…</span>) : m.content}
              {m.refs && m.refs.length > 0 && <div className="row small" style={{ marginTop: 6 }}>{m.refs.map((r) => <Link key={r.id} className="tag" to={`/exercises/${r.id}`}>{r.name}</Link>)}</div>}
              {m.role === 'assistant' && m.action && m.content && <ChatActionView action={m.action} answeredLater={answeredLater(m.action, msgs.slice(i + 1))} />}
              {m.model?.fallback && <div className="small muted">Answered by a backup model.</div>}
            </div>
          ))}
          <div ref={end} />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {msgs.length === 0 && <div className="chips">{(suggestions.data ?? []).map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}</div>}
        <form className="composer" onSubmit={submit}>
          <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask your coach…" aria-label="Message" maxLength={2000} />
          {busy ? <button type="button" className="btn" onClick={() => abort.current?.abort()}>Stop</button> : <button className="btn primary" disabled={!input.trim()}>Send</button>}
        </form>
      </section>
    </div>
  );
}
