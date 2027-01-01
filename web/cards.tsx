import { useEffect, useRef, useState, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ContactRound, Plus, Minus, Upload, Copy, Download, Pencil, Trash2, ShieldCheck, UserRound, UsersRound, X, FileInput, Backpack, UserRoundCheck, LockOpen, LockKeyhole, Check, ScrollText } from 'lucide-react';
import { blankActor, PublicActor, showValue, Group, keys, labels } from './roles';
import { Sheet, View } from './engine';
import { Editor, meter, titleBlock } from './editor';
import { parseCards, one, saveJSON, exportable } from './transfer';
type Mode = 'team' | 'detail' | 'create' | 'edit' | 'import' | 'assign' | 'delete' | 'export';
type Props = {
  room: View;
  action: (op: string, params: Record<string, unknown>) => Promise<View>;
  online: boolean;
};
function Modal({
  close,
  children,
  title,
  extra
}: {
  close: () => void;
  children: ReactNode;
  title: string;
  extra: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    ref.current!.scrollTop = 0;
  }, [title]);
  return createPortal(<dialog ref={ref} className="rc rc-dialog cardsDialog" aria-label={title} onCancel={e => {
    e.preventDefault();
    close();
  }}>
 <div className="rc-head"><div className="rc-spread"><div><small>{extra}</small><h2><ContactRound />{title}</h2></div>
 <button className="rc-icon" onClick={close} aria-label="关闭角色卡"><X /></button></div></div>
 {children}</dialog>, document.body);
}
function Importer({
  choose,
  bind,
  busy
}: {
  choose: (a: PublicActor) => void;
  bind: ReactNode;
  busy: boolean;
}) {
  const [txt, write] = useState(''),
    [options, set] = useState<PublicActor[]>([]),
    [chosen, select] = useState(0),
    [err, report] = useState('');
  function parse(text: string) {
    try {
      set(parseCards(text));
      select(0);
      report('');
    } catch (e) {
      report((e as Error).message);
    }
  }
  const a = options[chosen];
  return <div className="rc-column">
 {bind}
 {!a ? <><p>选择夜幕角色卡 JSON 文件，或粘贴卡片代码。队伍备份可在本机逐张挑选，只有确认的那一张会提交。</p>
 <label className="rc-file uploadZone"><Upload />选择角色卡文件<input type="file" aria-label="选择角色卡文件" accept=".json,.txt,application/json,text/plain" onChange={async e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (file.size > 12000000) {
            report('文件过大，请导出单张卡。');
            return;
          }
          try {
            parse(await file.text());
          } catch {
            report('文件读取失败，请试试卡片代码。');
          }
        }} /></label>
 <label>卡片代码<textarea aria-label="卡片代码" rows={4} placeholder="夜幕角色卡1 …" value={txt} onChange={e => {
          write(e.target.value);
          report('');
        }} /></label>
 {err && <div className="rc-error" role="alert">{err}</div>}
 <div className="rc-actions"><button className="rc-main" disabled={!txt.trim()} onClick={() => parse(txt)}>预览角色卡</button></div></> : <>
 {options.length > 1 && <label>选择卡片<select value={chosen} onChange={e => select(+e.target.value)}>{options.map((p, i) => <option key={i} value={i}>{i + 1} · {p.name} {p.player}（v{p.rev}）</option>)}</select></label>}
 {titleBlock(a)}
 <div className="rc-tip">即将导入 v{a.rev}。请核对以下资料。KP 私密备注和旧修改记录不会导入。</div>
 {a.status && <span className="rc-status">{a.status}</span>}
 {keys.map(k => a[k].length > 0 && <div className="rc-facts" key={k}><h3>{labels[k]}</h3><div>{a[k].map(f => <div key={f.label}><span>{f.label}</span><b>{showValue(f)}</b></div>)}</div></div>)}
 <div className="rc-read"><h3>道具 · {a.inventory.length}</h3>{a.inventory.map((g, i) => <p key={i}>{g.name} × {g.qty}　{g.description}</p>)}</div>
 {a.notes && <div className="rc-read"><h3>背景与备注</h3><p>{a.notes}</p></div>}
 <div className="rc-foot"><div className="rc-actions"><button onClick={() => set([])}>重新选择</button><button disabled={busy} className="rc-main" onClick={() => choose(a)}><Check />确认导入</button></div></div>
 </>}
 </div>;
}
function Stepper({
  name,
  value,
  min,
  max,
  busy,
  onSave
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  busy: boolean;
  onSave: (n: number) => void;
}) {
  const [raw, set] = useState('' + value);
  const [error, warn] = useState(false);
  useEffect(() => {
    set('' + value);
    warn(false);
  }, [value]);
  function submit() {
    const n = Number(raw);
    const bad = !raw.trim() || !Number.isInteger(n) || n < min || n > max;
    warn(bad);
    set('' + value);
    if (!bad && !busy && value !== n) onSave(n);
  }
  return <div><div className="rc-adjust">
 <button aria-label={name + ' 减一'} disabled={busy || value <= min} onClick={() => onSave(value - 1)}><Minus /></button>
 <input aria-label={name + ' 当前值'} inputMode={min >= 0 ? 'numeric' : 'text'} disabled={busy} value={raw} onChange={e => set(e.target.value)} onFocus={e => e.target.select()} onBlur={submit} onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          e.preventDefault();
          set('' + value);
        }
      }} />
 <button aria-label={name + ' 加一'} disabled={busy || value >= max} onClick={() => onSave(value + 1)}><Plus /></button>
 </div>{error && <small className="rc-error">请填 {min} 到 {max} 的整数</small>}</div>;
}
function Transfer({
  a
}: {
  a: PublicActor;
}) {
  const code = '夜幕角色卡1 ' + JSON.stringify(exportable(a));
  const area = useRef<HTMLTextAreaElement>(null);
  const [msg, say] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      say('卡片代码已复制。');
    } catch {
      area.current?.focus();
      area.current?.select();
      say('请手动复制选中的代码。');
    }
  }
  return <div className="rc-column">{titleBlock(a)}
 <p>导出当前数值、物品和备注。下次开团可直接导入这张卡。</p>
 <div className="rc-actions"><button onClick={() => one(a)} className="rc-main"><Download />下载角色卡 JSON</button><button onClick={copy}><Copy />复制卡片代码</button></div>
 <textarea aria-label="卡片代码" rows={6} ref={area} readOnly value={code} onFocus={e => e.target.select()} />
 <div role="status">{msg}</div></div>;
}
export function Cards({
  room,
  action,
  online
}: Props) {
  const me = room.people.find(x => x.id === room.me)!;
  const kp = me.kp,
    cards = room.cards || [],
    mine = cards.find(x => x.owner === me.id);
  const [mode, page] = useState<Mode | null>(null),
    [selected, focus] = useState(''),
    [owner, assign] = useState('');
  const [draft, edit] = useState<PublicActor>(() => blankActor()),
    [stamp, mark] = useState(0);
  const [error, warn] = useState(''),
    [busy, wait] = useState(false),
    [msg, say] = useState(''),
    [q, search] = useState('');
  const dirty = useRef(false),
    saving = useRef(false);
  const current = cards.find(c => c.uid === selected);
  const people = room.people;
  const getOwner = (c: Sheet) => people.find(p => p.id === c.owner)?.name || '未分配';
  const free = people.filter(p => !cards.some(c => c.owner === p.id));
  const eligible = people.filter(p => !cards.some(c => c.owner === p.id && c.uid !== current?.uid));
  const title = mode ? {
    team: '队伍角色卡',
    detail: kp ? '角色详情' : '我的角色卡',
    create: '新建角色卡',
    edit: '编辑角色卡',
    import: '导入角色卡',
    assign: '分配角色卡',
    delete: '移除角色卡',
    export: '导出角色卡'
  }[mode] : '';
  const can = (c: Sheet) => kp || c.editable;
  const disable = busy || !online;
  const blocked = !kp && !!mine;
  function go(next: Mode | null, card?: Sheet, target?: string) {
    if (saving.current) return;
    if (dirty.current && !confirm('要放弃未保存的修改吗？')) return;
    dirty.current = false;
    warn('');
    say('');
    search('');
    page(next);
    focus(card?.uid || '');
    mark(card?.stamp || 0);
    const who = target ?? card?.owner ?? (kp ? '' : me.id);
    assign(who);
    if (next === 'create') edit({
      ...blankActor(),
      player: people.find(x => x.id === who)?.name || ''
    });
    if (next === 'edit' && card) edit(card.data);
  }
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, []);
  useEffect(() => {
    if (!selected || current) return;
    dirty.current = false;
    page(kp ? 'team' : null);
    focus('');
    warn('这张卡已被移除或重新分配。');
  }, [selected, !!current]);
  useEffect(() => {
    if (!msg) return;
    const task = setTimeout(() => say(''), 3500);
    return () => clearTimeout(task);
  }, [msg]);
  async function request(op: string, payload: Record<string, unknown>, note: string, after?: (v: View) => void) {
    if (saving.current) return;
    if (!online) {
      warn('连接中断，请等待恢复。');
      return;
    }
    saving.current = true;
    wait(true);
    warn('');
    say('');
    try {
      const next = await action(op, payload);
      dirty.current = false;
      after?.(next);
      say(note);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      saving.current = false;
      wait(false);
    }
  }
  function save(a: PublicActor) {
    const newCard = mode !== 'edit';
    if (newCard && blocked) {
      warn('已有一张卡，请联系 KP 查看。');
      return;
    }
    const nextOwner = newCard ? owner : current?.owner;
    const data = {
      ...a,
      player: a.player || people.find(p => p.id === nextOwner)?.name || ''
    };
    void request('saveCard', {
      data,
      owner: nextOwner,
      uid: newCard ? '' : selected,
      stamp
    }, '角色卡已同步', v => {
      const added = v.cards?.find(x => !newCard ? x.uid === selected : !cards.some(c => c.uid === x.uid));
      focus(added?.uid || '');
      page(added ? 'detail' : kp ? 'team' : null);
    });
  }
  function patch(c: Sheet, data: PublicActor, note: string) {
    void request('saveCard', {
      data,
      uid: c.uid,
      stamp: c.stamp
    }, note);
  }
  function stat(c: Sheet, k: Group, i: number, val: number) {
    const field = c.data[k][i];
    patch(c, {
      ...c.data,
      [k]: c.data[k].map((x, j) => i === j ? {
        ...x,
        value: val
      } : x)
    }, field.label + ' 已调整为 ' + val);
  }
  const tracks = (c: Sheet) => !!c.data.tracks.length && <div className="rc-tracks">{c.data.tracks.map((f, i) => <div key={f.label} className="rc-track">
 <div className="rc-spread"><b>{f.label}</b>{f.limit !== null && <small>上限 {f.limit}</small>}</div>
 {meter(f, i)}
 {can(c) ? <Stepper name={c.data.name + ' ' + f.label} min={f.limit == null ? -99999 : 0} max={f.limit ?? 99999} busy={disable} value={f.value} onSave={v => stat(c, 'tracks', i, v)} /> : <b>{showValue(f)}</b>}
 </div>)}</div>;
  function opening(id?: string) {
    return <><button className="rc-main" onClick={() => go('create', undefined, id)}><Plus />新建角色卡</button>
  <button onClick={() => go('import', undefined, id)}><FileInput />导入角色卡</button></>;
  }
  const binding = kp ? <div className="rc-tip"><label>分配给
 <select aria-label="分配给" value={owner} onChange={e => assign(e.target.value)}>
 <option value="">暂不分配 · 仅 KP 可见</option>
 {eligible.map(p => <option key={p.id} value={p.id}>{p.name}{p.kp ? '（KP）' : ''}</option>)}</select></label>
 <small>每人可持有一张卡。分配后，持卡人可以看到全部数值、道具和备注。</small></div> : <div className="rc-tip">仅你和 KP 可以查看。提交后由 KP 管理，需要改动时可以请 KP 开放编辑。</div>;
  function openBag(c: Sheet) {
    go('edit', c);
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('equipment')?.scrollIntoView({
      block: 'start'
    })));
  }
  function row(c: Sheet) {
    const a = c.data;
    return <div key={c.uid} className="rc-person">
   <div className="rc-spread"><button className="rc-identity" onClick={() => go('detail', c)}>{titleBlock(a)}</button>
   <span className="ownerTag">{getOwner(c)}</span></div>
   {a.status && <span className="rc-status">{a.status}</span>}
   {tracks(c)}
   <div className="rc-actions"><button className="rc-main" onClick={() => go('detail', c)}>查看详情</button><button onClick={() => go('edit', c)}><Pencil />编辑</button>
   <button onClick={() => openBag(c)}><Backpack />道具 · {a.inventory.length}</button>
   <button onClick={() => go('assign', c)}><UserRoundCheck />分配</button></div>
  </div>;
  }
  const filtered = cards.filter(c => [c.data.name, getOwner(c), c.data.player, c.data.job, ...c.data.inventory.map(x => x.name), ...c.data.skills.map(x => x.label)].join(' ').toLowerCase().includes(q.trim().toLowerCase()));
  function detail(c: Sheet) {
    const a = c.data,
      pl = people.find(x => x.id === c.owner && !x.kp);
    return <div className="rc-column">
   <div className="rc-spread">{titleBlock(a)}<span className="ownerTag">{getOwner(c)}</span></div>
   {a.status && <span className="rc-status">{a.status}</span>}
   <div className="rc-actions">
   {can(c) && <button className="rc-main" onClick={() => go('edit', c)}><Pencil />编辑全部</button>}
   <button onClick={() => go('export', c)}><Download />导出角色卡</button>
   {kp && <button onClick={() => go('assign', c)}><UserRoundCheck />分配角色卡</button>}
   {kp && pl && <button disabled={disable} onClick={() => request('editAccess', {
          uid: c.uid,
          stamp: c.stamp,
          editable: !c.editable
        }, c.editable ? '已收回编辑权限' : '已允许本人编辑')}>{c.editable ? <LockKeyhole /> : <LockOpen />}{c.editable ? '收回编辑权限' : '允许本人编辑'}</button>}
   </div>
   <div className="miniInfo"><ShieldCheck />{kp ? pl ? c.editable ? '本人和 KP 均可编辑' : '只有 KP 可编辑' : '仅 KP 可编辑' : c.editable ? 'KP 已允许你编辑' : '由 KP 管理，修改后会自动同步'}　·　v{a.rev}</div>
   {tracks(c)}
   <div className="rc-group"><div className="rc-spread"><h3><Backpack />道具 · {a.inventory.length}</h3>{can(c) && <button onClick={() => openBag(c)}><Pencil />管理道具</button>}</div>
   {!a.inventory.length && <small>还没有添加道具</small>}
   {a.inventory.map((g, i) => <div className="itemLine" key={i}><div><strong>{g.name}</strong>{g.description && <p>{g.description}</p>}</div>
   {can(c) ? <Stepper value={g.qty} min={0} max={99999} busy={disable} name={g.name + ' 数量'} onSave={qty => patch(c, {
            ...a,
            inventory: a.inventory.map((x, j) => j === i ? {
              ...x,
              qty
            } : x)
          }, g.name + ' × ' + qty)} /> : <b>× {g.qty}</b>}</div>)}</div>
   {(['attrs', 'skills'] as const).map(k => !!a[k].length && <div className="rc-facts" key={k}><h3>{labels[k]}</h3><div>{a[k].map(f => <div key={f.label}><span>{f.label}</span><b>{showValue(f)}</b></div>)}</div></div>)}
   {a.notes && <div className="rc-read"><h3>背景与备注</h3><p>{a.notes}</p></div>}
   <div className="rc-spread"><small>最近更新　{c.by} · {new Date(c.changedAt).toLocaleString('zh-CN', {
            hour12: false
          })}</small>
    {kp && <button className="rc-remove" onClick={() => go('delete', c)}><Trash2 />移除卡片</button>}</div>
  </div>;
  }
  const visible = kp ? cards : mine ? [mine] : [];
  const back = () => go(selected && current ? 'detail' : kp ? 'team' : null, current);
  const roll = room.rolls?.[0];
  return <>
 <div className="rc cardStrip">
 <div className="rc-spread stripLine"><div><h2><ContactRound />{kp ? '队伍角色卡' : '我的角色卡'}{kp && <span className="cardCount">{cards.length}</span>}</h2>
 <small>{kp ? '全队数值和道具由你管理' : mine ? mine.editable ? '可自行编辑 · 与 KP 同步' : '仅你和 KP 可见 · KP 管理' : '进房建卡，或导入已有的夜幕角色卡'}</small></div>
 <div className="rc-actions">{!mine && !kp && opening(me.id)}{kp && <><button onClick={() => go('import')}><FileInput />导入角色卡</button><button className="rc-main" onClick={() => go('team')}><UsersRound />管理全队</button></>}
 {!kp && mine && <button className="rc-main" onClick={() => go('detail', mine)}>查看角色卡</button>}</div></div>
 {!!visible.length && <div className="summaryRows" aria-live="polite">{visible.map(c => <button className="summaryRow" key={c.uid} onClick={() => go('detail', c)}>
 <span className="rc-seal">{Array.from(c.data.name)[0]}</span>
 <span><b>{c.data.name}</b><small>{kp && getOwner(c) + ' · '}{c.data.tracks.slice(0, 3).map(f => f.label + ' ' + showValue(f)).join('　') || '道具 ' + c.data.inventory.length + ' 种'}</small></span>
 </button>)}</div>}
 </div>
 {mode && <Modal title={title} extra={(kp ? 'KP' : 'PL') + ' · ' + room.label} close={() => go(null)}>
 <div className="alertZone">{!online && <div role="alert" className="rc-error">正在重连，暂不能保存。</div>}
 {error && <div className="rc-error" role="alert">{error}</div>}
 {(msg || busy) && <div role="status">{busy ? '同步中…' : msg}</div>}</div>
 <div className="rc-body" key={mode + selected}>
 {mode !== 'team' && <button className="rc-link goBack" onClick={mode === 'detail' ? () => go(kp ? 'team' : null) : back}>{mode === 'detail' ? kp ? '返回全队' : '返回骰房' : current ? '返回角色详情' : kp ? '返回全队' : '返回骰房'}</button>}
 {mode === 'team' && kp && <>
  <div className="rc-tools"><div className="rc-actions">{opening()}</div>
  {!!cards.length && <button onClick={() => saveJSON('队伍角色卡-' + Date.now(), {
              format: 'night-party-1',
              characters: cards.map(c => exportable(c.data))
            })}><Download />导出全队</button>}</div>
  {cards.length > 1 && <input type="search" aria-label="搜索队伍" placeholder="搜索角色、玩家、技能或道具…" value={q} onChange={e => search(e.target.value)} />}
  {!!free.filter(x => !x.kp).length && <div className="pendingList"><small>尚未持卡 · 点昵称代建</small>
  {free.filter(x => !x.kp).map(x => <button key={x.id} onClick={() => go('create', undefined, x.id)}><Plus />{x.name}</button>)}</div>}
  {!cards.length && <div className="rc-empty"><UsersRound /><h3>等待玩家提交角色卡</h3><p>也可以先建卡或导入，等玩家加入后再分配。</p></div>}
  {!!cards.length && !filtered.length && <p>没有匹配的角色</p>}
  {filtered.map(row)}
 </>}
 {mode === 'detail' && current && detail(current)}
 {mode === 'create' && blocked ? <p>KP 已给你分配角色卡，请返回骰房查看。</p> : (mode === 'create' || mode === 'edit') && <Editor a={draft} busy={disable || mode === 'edit' && current?.stamp !== stamp} creating={mode === 'create'} dirty={() => {
          dirty.current = true;
        }} onSave={save} cancel={back}>
 {mode === 'create' ? binding : current?.stamp !== stamp ? <div className="rc-error">此卡在另一端已更新，请返回详情查看新值后再编辑。</div> : <small>保存后会同步给持卡人和 KP。上限可留空。</small>}</Editor>}
 {mode === 'import' && <Importer busy={disable} choose={save} bind={binding} />}
 {mode === 'export' && current && <Transfer a={current.data} />}
 {mode === 'assign' && kp && current && <div className="rc-column">{titleBlock(current.data)}{binding}
 <p>更换持卡人会收回前一位的查看权限，新持卡人默认只能查看。</p>
 <div className="rc-actions"><button onClick={back}>取消</button><button className="rc-main" disabled={disable || owner === current.owner} onClick={() => request('assignCard', {
              uid: current.uid,
              stamp,
              owner
            }, '分配已更新', () => page('detail'))}>确认分配</button></div></div>}
 {mode === 'delete' && kp && current && <div className="rc-column"><p>移除「{current.data.name}」的角色卡和道具？角色卡将从房内删除。建议先导出。</p>
 <div className="rc-actions"><button onClick={back}>取消</button><button onClick={() => one(current.data)}>导出</button><button className="rc-remove" disabled={disable} onClick={() => request('deleteCard', {
              uid: current.uid,
              stamp
            }, '已移除卡片', () => {
              focus('');
              page('team');
            })}>确认移除</button></div></div>}
 </div>
 {roll && mode !== 'edit' && mode !== 'create' && <div className="rollHint" aria-live="polite"><ScrollText />最新公开骰点　{roll.who}　{roll.what}　{roll.values.length}D{roll.sides}{roll.mod > 0 ? ' + ' + roll.mod : roll.mod < 0 ? ' − ' + Math.abs(roll.mod) : ''} = {roll.total}</div>}
 </Modal>}
 </>;
}
