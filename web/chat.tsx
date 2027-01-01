import { useEffect, useState, useRef } from 'react';
import { MessagesSquare, Send, LockKeyhole, Users, X } from 'lucide-react';
import type { View } from './engine';
type Props = {
  room: View;
  online: boolean;
  action: (op: string, p: Record<string, unknown>) => Promise<View>;
  jump: {
    current: (id: string) => void;
  };
};
export function Chat({
  room,
  online,
  action,
  jump
}: Props) {
  const host = room.people.find(p => p.kp)!;
  const kp = host.id === room.me;
  const peers = room.people.filter(p => kp ? !p.kp : p.kp);
  const [open, show] = useState(false),
    [target, to] = useState('all'),
    [draft, set] = useState<Record<string, string>>({}),
    [busy, wait] = useState(false),
    [err, warn] = useState('');
  const [seen, mark] = useState<Record<string, number>>({});
  const history = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const threads = room.threads || {};
  const key = (id: string) => id === 'all' || kp ? id : room.me;
  const messages = threads[key(target)] || [],
    last = messages.at(-1)?.id || 0;
  const peer = peers.find(p => p.id === target),
    priv = target !== 'all',
    gone = priv && !peer;
  const value = draft[target] || '';
  function unread(id: string) {
    return (threads[key(id)] || []).filter(m => m.by !== room.me && m.id > (seen[id] || 0)).length;
  }
  const total = unread('all') + peers.reduce((sum, p) => sum + unread(p.id), 0);
  function badge(n: number) {
    return n ? ' (' + n + ')' : '';
  }
  function choose(id: string) {
    to(id);
    show(true);
    warn('');
  }
  useEffect(() => {
    jump.current = choose;
    return () => {
      jump.current = () => {};
    };
  }, [jump]);
  useEffect(() => {
    if (!open) return;
    mark(prev => ({
      ...prev,
      [target]: last
    }));
    const el = history.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open, target, last]);
  const pending = useRef({
    id: '',
    target: '',
    body: ''
  });
  async function submit() {
    const body = value.trim();
    if (!body || busy || !online || gone) return;
    wait(true);
    warn('');
    if (pending.current.body !== body || pending.current.target !== target) pending.current = {
      body,
      target,
      id: crypto.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)
    };
    try {
      await action('chat', {
        target,
        text: body,
        action: pending.current.id
      });
      pending.current = {
        id: '',
        target: '',
        body: ''
      };
      set(prev => ({
        ...prev,
        [target]: prev[target] === value ? '' : prev[target]
      }));
    } catch (e) {
      warn((e as Error).message);
    } finally {
      wait(false);
      input.current?.focus();
    }
  }
  if (!open) return <button className="talkLaunch" onClick={() => show(true)} aria-label={'打开聊天' + badge(total)}><MessagesSquare />聊天{total > 0 && <b>{total > 99 ? '99+' : total}</b>}</button>;
  return <aside aria-label="聊天窗口" className={'talkBox' + (priv ? ' privateTalk' : '')} onKeyDown={e => {
    if (e.key === 'Escape') show(false);
  }}>
 <div className="talkTop"><MessagesSquare />房间聊天<span>{total > 0 ? total + ' 条未读' : ''}</span><button onClick={() => show(false)} aria-label="收起聊天"><X /></button></div>
 <div className="talkTo">{priv ? <LockKeyhole /> : <Users />}
 <select aria-label="聊天对象" value={target} disabled={busy} onChange={e => choose(e.target.value)}>
 <option value="all">全房间 · 所有人{badge(unread('all'))}</option>
 {gone && <option value={target}>对方已离房</option>}
 {peers.map(p => <option key={p.id} value={p.id}>私聊 · {p.kp ? 'KP ' : ''}{p.name}{badge(unread(p.id))}{p.online ? '' : ' · 离线'}</option>)}
 </select></div>
 <div className="talkScope">{gone ? '该私聊已结束，请选择其他会话。' : priv ? '仅你和 ' + peer?.name + ' 在房间内可见' : '房间内所有人可见，包括后来加入的成员'}</div>
 <div ref={history} className="talkHistory" role="log" aria-label={priv ? '私聊记录' : '房间聊天记录'} key={target}>
 {!messages.length && <div className="talkEmpty">{priv ? <LockKeyhole /> : <MessagesSquare />}{gone ? '对方已离开' : priv ? '可以在这里单独交流' : '和大家打个招呼吧'}</div>}
 {messages.map(m => <div key={m.id} className={'talkItem' + (m.by === room.me ? ' mine' : '')}>
 <div>{m.kp && <em className="gold">KP</em>}<b>{m.who}</b><time>{new Date(m.at).toLocaleTimeString('zh-CN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false
            })}</time></div>
 <p>{m.text}</p></div>)}
 </div>
 {err && <div className="problem" role="alert">{err}</div>}
 <form onSubmit={e => {
      e.preventDefault();
      void submit();
    }}>
 <textarea ref={input} aria-label="聊天内容" maxLength={500} rows={2} disabled={gone} value={value} placeholder={gone ? '请切换会话' : priv ? '私聊 ' + peer?.name : '发送给所有人…'} onChange={e => {
        set({
          ...draft,
          [target]: e.target.value
        });
        warn('');
      }} onKeyDown={e => {
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
          e.preventDefault();
          void submit();
        }
      }} />
 <div className="line"><small>{!online ? '重连中…' : value.length > 420 ? value.length + '/500' : 'Enter 发送 · Shift+Enter 换行'}</small>
 <button disabled={busy || !value.trim() || !online || gone} className="sendChat"><Send />{busy ? '发送中' : priv ? '私发' : '发送'}</button></div></form>
 </aside>;
}
