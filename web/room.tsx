'use client';
import {Sky} from './sky';
import {Studio} from './studio';

import { useState, useRef, useEffect, FormEvent } from 'react';
import { BookOpen, KeyRound, Users, Copy, Check, Dices, LockKeyhole, LockOpen, LogOut, ScrollText, UserRound, DoorOpen, Download, X, ChevronDown, RotateCw, UserMinus, Link2, Clock3, Crown } from 'lucide-react';
import { HostNote, Invite } from './invite';
import { Chat } from './chat';
import { Cards } from './cards';
import type { View, Roll } from './engine';
type Ticket = {
  code: string;
  token: string;
  expires: number;
  name: string;
  label: string;
  kp?: boolean;
};
const read = (key: string) => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') as Ticket | null;
  } catch {
    return null;
  }
};
const write = (key: string, value: Ticket | null) => {
  try {
    if (!value) localStorage.removeItem(key);else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};
const norm = (v: string) => (v.match(/[#?]join=([A-Za-z0-9-]+)/i)?.[1] || v).replace(/[-\s]/g, '').toUpperCase();
const clock = (n: number) => new Date(n).toLocaleTimeString('zh-CN', {
  hour12: false,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit'
});
const expr = (r: Roll) => r.values.length + 'D' + r.sides + (r.mod > 0 ? ' + ' + r.mod : r.mod < 0 ? ' − ' + Math.abs(r.mod) : '');
function save(room: View, hidden = false) {
  const data = [room.label + (hidden ? ' · KP 暗骰记录' : ' · 公开掷骰记录'), ...(room.rolls || []).slice().reverse().map(r => ['#' + r.id, new Date(r.at).toLocaleString('zh-CN'), r.kp ? 'KP' : 'PL', r.who, r.what, expr(r), '[' + r.values.join('，') + ']', '合计 ' + r.total].filter(Boolean).join('   '))].join('\n');
  const a = document.createElement('a');
  a.download = (hidden ? 'KP暗骰记录-' : '公开掷骰记录-') + Date.now() + '.txt';
  a.href = URL.createObjectURL(new Blob(['\ufeff', data], {
    type: 'text/plain;charset=utf-8'
  }));
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
class Failure extends Error {
  constructor(public status: number, msg: string) {
    super(msg);
  }
}
async function api(base: string, fields: Record<string, unknown>) {
  const c = new AbortController(),
    t = setTimeout(() => c.abort(), ['stage','media'].includes(String(fields.op)) ? 90000 : 10000);
  try {
    const res = await fetch(base + '/api/table', {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'Content-Type': 'text/plain;charset=UTF-8'
      },
      body: JSON.stringify(fields),
      signal: c.signal,
      cache: 'no-store'
    });
    const obj = (await res.json()) as View & {
      error?: string;
    };
    if (!res.ok || obj.error) throw new Failure(res.status, obj.error || '暂时无法连接。');
    if (!obj.closed && !obj.me && !['voice','media','history','broadcast'].includes(String(fields.op))) throw Error();
    return obj;
  } catch (e) {
    if (e instanceof Failure) throw e;
    throw new Failure(0, '无法连接骰房，请检查网络或稍后重试。');
  } finally {
    clearTimeout(t);
  }
}
const help = [['怎么聊天？', '点右下角「聊天」，默认发给全房间。点上方选择对象，或在成员旁点「私聊」。KP 和玩家可以双向私聊，玩家之间不能私聊。公聊保留最近 200 条，每个私聊保留 80 条，玩家退出或被移除时清除对应私聊。'], ['怎么暗骰？', 'KP 选择「暗骰」后再掷。暗骰记录仅向 KP 显示，和公开记录分别保留最近 200 次，分开导出。切回「公开」后掷骰才会公开。私聊与暗骰存放在开服电脑上，不是端到端加密。'], ['怎么提交角色卡？', '进入房间后选「新建角色卡」或「导入角色卡」。每人可持有一张。支持夜幕单卡 JSON 和卡片代码，旧卡的装备说明在备注中。'], ['谁能修改角色？', '卡片只对持卡人和 KP 可见。提交后由 KP 管理，KP 可开放本人编辑、代建卡或重新分配。玩家离开后，卡留给 KP 保管。关房或到期前请导出。'], ['怎么开房？', 'KP 选「创建房间」，填昵称后创建。在本机页面点「邀请朋友」，粘贴 cpolar 的 HTTPS 公网地址后检查并复制邀请链接。在公网首页开房时可直接复制邀请链接。请只发给本团玩家。'], ['谁能看到掷骰？', '有邀请码的人可以加入，成员到齐后可锁房。房内可见昵称、检定用途、每颗骰子的点数、修正和合计。点数由服务器生成，通常约 2 秒刷新一次。'], ['断线后怎么办？', '保留浏览器数据，原设备刷新即可尝试恢复身份。换浏览器或清除数据无法恢复 KP 身份。已加入的成员在锁房后仍可重连。'], ['记录能保存多久？', '每间最多 24 人，保留最近 200 次结果。建房 24 小时后失效。KP 结束房间会删除房间记录，请提前导出。']];
export function Room({
  base = '',
  role = '',
  art = '/dice.webp',
  logo = '/favicon.svg',
  hide,
  update
}: {
  base?: string;
  role?: string;
  art?: string;
  logo?: string;
  hide?: () => void;
  update?: (r: View | null) => void;
}) {
  const key = 'yemu-room4:' + base + ':' + role;
  const [join, switchMode] = useState(role === 'PL'),
    [name, nick] = useState(''),
    [invite, code] = useState(''),
    [label, title] = useState('');
  const [ticket, auth] = useState<Ticket | null>(null),
    now = useRef<Ticket | null>(null),
    [room, display] = useState<View | null>(null),
    latest = useRef<View | null>(null);
  const [busy, wait] = useState(''),
    [err, warn] = useState(''),
    [online, signal] = useState(false),
    retry = useRef(() => {});
  const [info, show] = useState(false),
    [ask, prompt] = useState<{
      op: string;
      member?: string;
      title: string;
      desc: string;
    } | null>(null),
    [copied, notify] = useState(''),
    [fallback, text] = useState('');
  const [count, n] = useState('1'),
    [sides, d] = useState('100'),
    [mod, m] = useState('0'),
    [what, note] = useState(''),
    [limit, more] = useState(30),
    [persisted, stored] = useState(true);
  const [secret, mode] = useState(false),
    jump = useRef<(id: string) => void>(() => {});
  const me = room?.people.find(p => p.id === room.me),
    hidden = !!me?.kp && secret;
  const rolls = (hidden ? room?.hiddenRolls : room?.rolls) || [],
    rollCount = (hidden ? room?.hiddenSeq : room?.seq) || 0;
  const isRoll = (op: string) => op === 'roll' || op === 'hiddenRoll';
  function apply(next: View) {
    const prev = latest.current;
    if (prev && next.version < prev.version) return;
    const value = {
      ...next,
      threads: next.threads ?? prev?.threads ?? {},
      hiddenRolls: next.hiddenRolls ?? prev?.hiddenRolls ?? [],
      cards: next.cards ?? prev?.cards ?? [],
      rolls: next.rolls || prev?.rolls || []
    };
    latest.current = value;
    display(value);
    signal(true);
    update?.(value);
  }
  function exit(msg: string, forget = true) {
    const old = now.current;
    if (old && forget) {
      if (read(key + old.code)?.token === old.token) write(key + old.code, null);
      if (read(key)?.token === old.token) write(key, null);
    }
    try {
      sessionStorage.removeItem(key + '-tab');
    } catch {}
    mode(false);
    note('');
    now.current = null;
    latest.current = null;
    display(null);
    auth(null);
    warn(msg);
    prompt(null);
    signal(false);
    more(30);
    text('');
    update?.(null);
    if (!role && location.hash.includes('join=')) history.replaceState(null, '', location.pathname);
  }
  function restore(s: Ticket) {
    try {
      sessionStorage.setItem(key + '-tab', JSON.stringify(s));
    } catch {}
    ;
    now.current = s;
    auth(s);
    nick(s.name);
    code(s.code);
    warn('');
  }
  useEffect(() => {
    const hash = role ? '' : norm(new URLSearchParams(location.hash.slice(1)).get('join') || '');
    const playerOnly = !role && location.hash === '#pl';
    if (hash || playerOnly) {
      switchMode(true);
      code(hash);
    }
    let tab: Ticket | null = null;
    try {
      tab = JSON.parse(sessionStorage.getItem(key + '-tab') || 'null');
    } catch {}
    const prev = tab && (!hash || tab.code === hash) && tab.expires > Date.now() ? tab : read(key + hash);
    if ((playerOnly || hash) && prev?.kp) return;
    if (prev?.token && prev.expires > Date.now() && (!hash || hash === prev.code)) restore(prev);
  }, []);
  useEffect(() => {
    if (!ticket) return;
    let active = true,
      busy = false,
      timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (!active || busy || !ticket || now.current !== ticket) return;
      clearTimeout(timer);
      busy = true;
      let delay = document.hidden ? 4500 : 1450;
      try {
        const next = await api(base, {
          op: 'poll',
          code: ticket.code,
          token: ticket.token,
          seq: latest.current?.seq ?? -1,
          chatRev: latest.current?.chatRev ?? -1,
          hiddenSeq: latest.current?.hiddenSeq ?? -1,
          cardRev: latest.current?.cardRev ?? -1
        });
        if (active && now.current === ticket) apply(next);
      } catch (e) {
        if (!active || now.current !== ticket) return;
        const ex = e as Failure;
        if (ex.status === 404 || ex.status === 401) {
          exit(ex.message);
          return;
        }
        signal(false);
        delay = 3000;
      } finally {
        busy = false;
        if (active && now.current === ticket) timer = setTimeout(poll, delay);
      }
    }
    retry.current = poll;
    void poll();
    const sync = () => {
      if (!document.hidden) void poll();
    };
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [ticket]);
  useEffect(() => {
    const timer = setTimeout(() => notify(''), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  async function enter(ev: FormEvent) {
    ev.preventDefault();
    if (busy) return;
    const id = norm(invite);
    if (!name.trim()) {
      warn('请填写昵称。');
      return;
    }
    if (join && id.length !== 10) {
      warn('请填写 10 位邀请码或粘贴邀请链接。');
      return;
    }
    const old = join ? read(key + id) : null;
    wait('entry');
    warn('');
    try {
      const next = await api(base, {
        op: join ? 'join' : 'create',
        code: id,
        label,
        name,
        token: old?.name === name.trim() ? old.token : undefined
      });
      const s = {
        kp: next.people.find(x => x.id === next.me)!.kp,
        token: next.token!,
        name: next.people.find(x => x.id === next.me)!.name,
        code: next.code,
        label: next.label,
        expires: next.expires
      };
      const keepKP = old?.kp && old.expires > Date.now() && !s.kp;
      stored(keepKP ? true : write(key, s) && write(key + s.code, s));
      restore(s);
      apply(next);
    } catch (e) {
      warn((e as Failure).message);
    } finally {
      wait('');
    }
  }
  async function send(op: string, params: Record<string, unknown> = {}) {
    if (!ticket || busy) return;
    wait(op);
    warn('');
    prompt(null);
    try {
      const payload = {
        op,
        code: ticket.code,
        token: ticket.token,
        ...params
      };
      let next;
      try {
        next = await api(base, payload);
      } catch (e) {
        if (!isRoll(op) || (e as Failure).status !== 0) throw e;
        next = await api(base, payload);
      }
      if (now.current !== ticket) return;
      if (next.closed) {
        exit(op === 'close' ? '房间已结束，记录已删除。' : '已退出房间。');
        return;
      }
      apply(next);
      if (isRoll(op)) note('');
    } catch (e) {
      const ex = e as Failure;
      if (ex.status === 404 || ex.status === 401) exit(ex.message);else warn(ex.status === 0 && isRoll(op) ? '暂时无法确认掷骰结果，请先核对记录。' : ex.message);
    } finally {
      wait('');
    }
  }
  async function cardAction(op: string, params: Record<string, unknown>) {
    const current = now.current;
    if (!current) throw new Error('已离开房间。');
    try {
      const next = await api(base, {
        ...params,
        op,
        code: current.code,
        token: current.token
      });
      if (now.current !== current) throw new Error('房间已切换。');
      apply(next);
      return next;
    } catch (e) {
      const ex = e as Failure;
      if (now.current === current) {
        if (ex.status === 404 || ex.status === 401) exit(ex.message);else retry.current();
      }
      throw e;
    }
  }
  function roll(e: FormEvent) {
    e.preventDefault();
    const action = globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    void send(hidden ? 'hiddenRoll' : 'roll', {
      action,
      count: +count,
      sides: +sides,
      mod: +mod,
      what
    });
  }
  async function copy(value: string, msg: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify(msg);
      text('');
    } catch {
      text(value);
    }
  }
  const errors = <>{err && <div className="problem" role="alert">{err}</div>}{!persisted && <div className="problem">浏览器未能保存身份，刷新后可能无法恢复。</div>}</>;
  return <div className={'night '+(ticket?'atTable':'atGate')}>
 <Sky/>
 <div className="top"><div className="width line"><div className="brand"><img alt="" src={logo} />夜幕手记<span>YEMU DICE</span></div>
 <div className="actions">{room && <button className={'connect ' + (online ? '' : 'off')} onClick={() => retry.current()} title="立即刷新"><i />{online ? '已连接' : '重连中'}</button>}
 <button className="manual" onClick={() => show(true)} aria-label="使用说明"><BookOpen /><span>使用说明</span></button>
 {hide && <button onClick={hide} aria-label="收起骰房"><X /></button>}</div></div></div>
 <HostNote inRoom={!!room} />
 {!ticket ? <div className="lobby width">
 <div className="book">
  <div className="poster" style={{
          backgroundImage: 'url("' + art + '")'
        }} />
  <div className="side">
  <div className="cap"><i />夜幕手记<i /></div>
  <h1>{join?'加入骰房':'创建骰房'}</h1>
  <div className="switch">{['创建房间', '加入房间'].map((v, i) => <button key={v} aria-pressed={i === 1 === join} onClick={() => {
              switchMode(i === 1);
              warn('');
            }}>{i === 0 ? <Crown /> : <KeyRound />}{v}</button>)}</div>
  <form className="entry" onSubmit={enter}>
  <label>你的昵称<div className="field"><UserRound /><input required maxLength={18} value={name} onChange={e => nick(e.target.value)} placeholder={join ? '玩家昵称或角色名' : '输入 KP 昵称'} /></div></label>
  {!join ? <label>房间名称 <small>选填</small><div className="field"><DoorOpen /><input maxLength={36} value={label} onChange={e => title(e.target.value)} placeholder="例如，周五晚的调查团" /></div></label> : <label>邀请码<div className="field"><KeyRound /><input required autoComplete="off" value={invite} onChange={e => code(e.target.value)} placeholder="10 位邀请码或邀请链接" /></div></label>}
  {errors}
  <button className="btn primary" disabled={!!busy}><Dices />{busy ? '正在连接…' : join ? '进入骰房' : '以 KP 身份开房'}</button>
  </form>
  <div className="foot"><Clock3 />房间有效期 24 小时，最多 24 人</div>
  {base && <a href={base + (join ? '/#pl' : '/')} rel="noreferrer" target="_blank">打开独立骰房网页</a>}
 </div></div></div> : !room ? <div className="waiting width"><h2>{ticket.label}</h2><p>正在恢复房间…</p>
 <div className="actions"><button className="btn" onClick={() => retry.current()}>重试</button><button className="btn" onClick={() => exit('', false)}>返回大厅</button></div></div> : <div className="width stage">
  <div className="line heading"><div><div className="folio">✦　{room.people.filter(x=>x.online).length} / {room.people.length} 在线　·　{room.seq} 次公开掷骰</div><h1>{room.label}</h1><div className="code"><button title="复制邀请码" onClick={() => copy(room.code, '已复制邀请码')}>邀请码 <b>{room.code.slice(0, 5)}-{room.code.slice(5)}</b><Copy /></button><span>{me?.kp ? 'KP' : 'PL'} · {ticket.name}</span></div></div>
  <div className="actions"><Invite key={room.code} base={base} code={room.code} copy={copy} />
  <button className="btn" onClick={() => prompt(me?.kp ? {
            op: 'close',
            title: '结束房间？',
            desc: '本房的角色卡、道具、聊天和骰点都会删除。请先在「管理全队」中导出角色卡，并在「记录」导出公开日志，另存暗骰。'
          } : {
            op: 'leave',
            title: '退出房间？',
            desc: '你的私聊记录将清除，角色卡会解除分配，由 KP 保管。请先导出。锁房后需 KP 解锁才能重新加入。'
          })}><LogOut />{me?.kp ? '结束房间' : '退出房间'}</button></div></div>
  {fallback && <label>请手动复制<input readOnly value={fallback} onFocus={e => e.target.select()} /></label>}
  {errors}
  <Studio key={room.me} room={room} online={online} action={cardAction} request={(op,params)=>api(base,{...params,op,code:ticket.code,token:ticket.token})}/>
  <Chat key={room.code + room.me + "talk"} room={room} jump={jump} online={online} action={cardAction} />
  <Cards key={room.code + room.me} room={room} action={cardAction} online={online} />
  <div className="grid">
  <section className={'panel pad' + (hidden ? ' secret' : '')}>
   <div className="line"><h2>{hidden ? <><LockKeyhole />KP 暗骰</> : <><Dices />公开掷骰</>}</h2><small>{hidden ? '仅 KP 可见' : '服务器生成点数'}</small></div>
   {me?.kp && <div className="rollMode">{[false, true].map(v => <button key={String(v)} disabled={!!busy} aria-pressed={hidden === v} onClick={() => {
              if (hidden !== v) {
                mode(v);
                note('');
                more(30);
                warn('');
              }
            }}>{v ? <><LockKeyhole />暗骰</> : <><Users />公开</>}</button>)}</div>}
   <div className="preset">{[100, 20, 12, 10, 8, 6, 4, 3].map(x => <button key={x} aria-pressed={+sides === x} onClick={() => d(String(x))}><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d={x===4?'M12 2 2 21H22ZM12 2v13L2 21M12 15l10 6':x===6||x===3?'M12 2 2 7v10l10 5 10-5V7ZM2 7l10 5 10-5M12 12v10':x===8||x===10?'M12 1 2 12l10 11 10-11ZM2 12h20L12 5 2 12l10 7 10-7':'M12 1 2 6v12l10 5 10-5V6ZM12 1 5 15h14ZM2 6l3 9 7 8 7-8 3-9-10 3Z'}/></svg>D{x}</button>)}</div>
   <form onSubmit={roll}>
   <div className="nums"><label>数量<input type="number" value={count} onChange={e => n(e.target.value)} required min={1} max={30} /></label>
   <label>面数<input type="number" value={sides} onChange={e => d(e.target.value)} required min={2} max={10000} /></label>
   <label>修正<input type="number" min={-999} max={999} value={mod} required onChange={e => m(e.target.value)} /></label></div>
   <input aria-label="检定用途" placeholder="检定用途，如侦查（选填）" maxLength={48} value={what} onChange={e => note(e.target.value)} />
   <button className="btn primary" disabled={!!busy || !online}><Dices />{isRoll(busy) ? '正在掷骰…' : (hidden ? '暗骰 · ' : '掷出 ') + (count || '?') + 'D' + (sides || '?') + (+mod > 0 ? ' + ' + mod : +mod < 0 ? ' − ' + Math.abs(+mod) : '')}</button></form>
  </section>
  <section key={String(hidden)} className={'panel feed' + (hidden ? ' secret' : '')}>
  <div className="line"><h2><ScrollText />{hidden ? '暗骰记录' : '公开记录'} <small>{rollCount} 次</small></h2><button className="text" disabled={!rolls.length} onClick={() => save({
              ...room,
              rolls
            }, hidden)}><Download />{hidden ? '导出暗骰' : '导出'}</button></div>
  {!rolls.length && <div className="empty"><img src={art} alt="" /><b>等待第一掷</b><span>{hidden ? '暗骰结果仅 KP 可见。' : '房内所有人都能看到掷骰结果。'}</span></div>}
  <div aria-live="polite" aria-relevant="additions">{rolls.slice(0, limit).map(r => <article key={r.id}>
    <div className="number"><small>#{r.id}</small><b>{r.total}</b></div><div className="roll">
    <div className="who"><em className={r.kp ? 'gold' : ''}>{r.kp ? 'KP' : 'PL'}</em><b>{r.who}</b><time>{clock(r.at)}</time></div>
    <div className="values"><b>{expr(r)}</b>{r.what && <span>{r.what}</span>}</div>
    {(r.values.length > 1 || r.mod !== 0) && <div className="chips">{r.values.map((v, i) => <span key={i}>{v}</span>)}</div>}
    </div></article>)}</div>
  {limit < rolls.length && <button className="text" onClick={() => more(limit + 40)}>加载更早记录</button>}
  {rollCount > 200 && <small>保留最近 200 次掷骰</small>}
  </section>
  <details className="panel members" open>
   <summary><Users />房间成员 <small>{room.people.filter(x => x.online).length} / {room.people.length} 在线</small><ChevronDown /></summary>
   {room.people.map(p => <div className="member" key={p.id}><i className={p.online ? '' : 'out'} /><b>{p.name}{room.me === p.id ? '（你）' : ''}</b><em className={p.kp ? 'gold' : ''}>{p.kp ? 'KP' : 'PL'}</em>
    {me && me.kp !== p.kp && <button className="whisper" aria-label={'私聊 ' + p.name} onClick={() => jump.current(p.id)}>私聊</button>}
    {me?.kp && !p.kp && <button aria-label={'移出 ' + p.name} onClick={() => prompt({
              op: 'remove',
              member: p.id,
              title: '移出「' + p.name + '」？',
              desc: '这位玩家将离开，私聊记录会清除，角色卡会保留给 KP。可先锁房，防止重新加入。'
            })}><UserMinus /></button>}</div>)}
   {me?.kp ? <button className="btn" disabled={!!busy} onClick={() => send('lock', {
            locked: !room.locked
          })}>{room.locked ? <LockOpen /> : <LockKeyhole />}{room.locked ? '解除锁定' : '锁定房间'}</button> : room.locked && <small>房间已锁定</small>}
   <small>有效至 {new Date(room.expires).toLocaleString('zh-CN', {
              month: 'numeric',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            })}</small>
  </details>
  </div>
 </div>}
 {copied && <div className="toast" role="status"><Check />{copied}</div>}
 {(info || ask) && <div className="shade" onClick={e => {
      if (e.target === e.currentTarget) {
        prompt(null);
        show(false);
      }
    }}><div className="panel pop" role="dialog" aria-modal="true">
 <div className="line"><h2>{ask?.title || '使用说明'}</h2><button onClick={() => {
            prompt(null);
            show(false);
          }} aria-label="关闭"><X /></button></div>
 {ask ? <><p>{ask.desc}</p><div className="actions"><button className="btn" onClick={() => prompt(null)}>取消</button><button className="btn danger" onClick={() => send(ask.op, {
              member: ask.member
            })}>确认{ask.op === 'close' ? '结束' : ask.op === 'remove' ? '移出' : '退出'}</button></div></> : help.map(([q, a]) => <div key={q}><b>{q}</b><p>{a}</p></div>)}</div></div>}
 </div>;
}
