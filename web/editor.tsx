import { useEffect, useRef, useState, FormEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ContactRound, Plus, Minus, Check, Upload, Copy, Download, History, Undo2, Pencil, Trash2, ShieldCheck, UserRound, UsersRound, BookOpen, HeartPulse, Sparkles, X, Search, FileInput, Send, SquarePen } from 'lucide-react';
import { Actor, PublicActor, Item, Group, keys, labels, record, shared, blankActor, cardText, decode, diff, showValue, saveFile, newID, sample } from './roles';
const time = (n: number) => n ? new Date(n).toLocaleString('zh-CN', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false
}) : '';
export function titleBlock(a: PublicActor) {
  return <div className="rc-name"><span className="rc-seal">{Array.from(a.name)[0]}</span><span><b>{a.name}</b><small>{[a.player && 'PL · ' + a.player, a.job, a.age && a.age + ' 岁'].filter(Boolean).join('　') || '未填写角色资料'}</small></span></div>;
}
export function meter(f: Item, index: number) {
  return f.limit != null && f.limit > 0 ? <div className={'rc-meter tone' + index % 4}><i style={{
      width: Math.min(100, 100 * f.value / f.limit) + '%'
    }} /></div> : null;
}
function changeError(f: Item, n: number) {
  return !Number.isInteger(n) || Math.abs(n) > 99999 ? '请输入 -99999 到 99999 的整数' : f.limit !== null && (n < 0 || n > f.limit) ? '可填范围为 0 到 ' + f.limit : '';
}
type DraftRow = Item & {
  uid: string;
};
const asRows = (items: Item[]): DraftRow[] => items.map(f => ({
  ...f,
  uid: newID()
}));
export function Editor({
  a,
  creating,
  onSave,
  cancel,
  dirty,
  busy,
  children
}: {
  a: PublicActor;
  creating: boolean;
  onSave: (next: PublicActor) => void;
  cancel: () => void;
  dirty: () => void;
  busy: boolean;
  children?: ReactNode;
}) {
  const fields = (source: Pick<Actor, Group>) => ({
    tracks: asRows(source.tracks),
    skills: asRows(source.skills),
    attrs: asRows(source.attrs)
  });
  const [inv, stock] = useState(() => a.inventory.map(i => ({
    ...i,
    key: newID()
  })));
  const [lists, setLists] = useState(() => fields(a));
  const [light, setLight] = useState(true);
  const [err, report] = useState('');
  const changed = useRef(false);
  function setMode(mode: boolean) {
    if (mode === light) return;
    if (changed.current && !confirm('切换模板会替换当前填写的数值、属性和技能。继续吗？')) return;
    setLists(fields(sample(mode)));
    setLight(mode);
    changed.current = false;
    report('');
  }
  function modify(k: Group, rows: DraftRow[]) {
    setLists({
      ...lists,
      [k]: rows
    });
    dirty();
    changed.current = true;
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      get = (name: string) => String(form.get(name) ?? '').trim();
    const next = {
      ...a,
      name: get('name'),
      player: get('player'),
      job: get('job'),
      age: get('age'),
      notes: get('notes'),
      status: get('status'),
      inventory: inv.map(g => ({
        name: get(g.key + 'name'),
        qty: Number(get(g.key + 'qty')),
        description: get(g.key + 'description')
      }))
    };
    if (!next.name) {
      report('请输入角色名。');
      return;
    }
    for (const k of keys) {
      const used = new Set<string>(),
        values: Item[] = [];
      for (const [i, row] of lists[k].entries()) {
        const label = get(row.uid + 'n'),
          value = get(row.uid + 'v'),
          limit = get(row.uid + 'm');
        if (!label) {
          report(labels[k] + '第 ' + (i + 1) + ' 项需要名称，或移除该行。');
          return;
        }
        if (used.has(label.toLowerCase())) {
          report(labels[k] + '中有重复名称「' + label + '」。');
          return;
        }
        used.add(label.toLowerCase());
        const f = {
          label,
          value: Number(value),
          limit: limit === '' ? null : Number(limit)
        };
        if (!value || changeError(f, f.value)) {
          report(label + ' 的当前值不符合范围，请核对上限和当前值。');
          return;
        }
        values.push(f);
      }
      next[k] = values;
    }
    if (!shared.safeParse(next).success) {
      report('请检查各项名称和数值范围。');
      return;
    }
    onSave(next);
  }
  const textField = (label: string, k: 'name' | 'player' | 'age' | 'job' | 'status', max: number, placeholder: string) => <label>{label}<input name={k} autoComplete="off" maxLength={max} defaultValue={a[k]} required={k === 'name'} placeholder={placeholder} /></label>;
  return <form className="rc-editor" onSubmit={submit} onChange={() => {
    report('');
    dirty();
  }}>
 {children}
 {creating && <div className="rc-templates"><div className="rc-actions"><button type="button" aria-pressed={light} onClick={() => setMode(true)}><Sparkles />COC 轻规则</button><button type="button" aria-pressed={!light} onClick={() => setMode(false)}><SquarePen />通用自定义</button></div>
 <small>{light ? '预填的是示例值，按本团规则修改。属性和派生值独立填写。' : '保留一项 HP，你可以自由增删数值、属性和技能。'}</small></div>}
 <div className="rc-grid">{textField('角色名 *', 'name', 60, '必填')}{textField('玩家昵称', 'player', 60, '对应的 PL')}{textField('职业 / 身份', 'job', 80, '例如记者')}{textField('年龄', 'age', 20, '选填')}</div>
 {textField('当前状态', 'status', 100, '如健康、受伤、昏迷、恐惧')}
 <div className="rc-group" id="equipment">
  <div className="rc-spread"><h3>道具 <small>{inv.length} 种</small></h3>
   <button type="button" disabled={inv.length >= 120} onClick={() => {
          dirty();
          stock([...inv, {
            key: newID(),
            name: '',
            qty: 1,
            description: ''
          }]);
        }}><Plus />添加道具</button></div>
  {!!inv.length && <div className="gearRow rc-rowtitle"><span>道具名</span><span>数量</span><span>说明</span><span /></div>}
  {inv.map((g, i) => <div key={g.key} className="gearRow">
   <input aria-label={'道具名称 ' + (i + 1)} name={g.key + 'name'} required maxLength={60} placeholder="如手电筒" defaultValue={g.name} />
   <input aria-label={'道具数量 ' + (i + 1)} name={g.key + 'qty'} type="number" required min={0} max={99999} defaultValue={g.qty} />
   <textarea aria-label={'道具说明 ' + (i + 1)} name={g.key + 'description'} maxLength={300} rows={1} placeholder="用途、耐久等（选填）" defaultValue={g.description} />
   <button className="rc-icon" type="button" aria-label={'移除道具 ' + (g.name || i + 1)} onClick={() => {
          dirty();
          stock(inv.filter(x => x !== g));
        }}><X /></button>
  </div>)}
 </div>
 {keys.map(k => <div className="rc-group" key={k} onChange={() => {
      changed.current = true;
    }}>
 <div className="rc-spread"><h3>{labels[k]}</h3><button type="button" disabled={lists[k].length >= 120} onClick={() => modify(k, [...lists[k], {
          label: '',
          value: 0,
          limit: null,
          uid: newID()
        }])}><Plus />添加{labels[k]}</button></div>
 {k === 'tracks' && <small>上限可留空。有上限时，当前值须在 0 与上限之间。</small>}
 {!!lists[k].length && <div className="rc-row rc-rowtitle"><span>名称</span><span>当前值</span><span>上限</span><span /></div>}
 {lists[k].map((r, i) => {
        const label = r.label || labels[k] + (i + 1);
        return <div key={r.uid} className="rc-row">
   <input name={r.uid + 'n'} defaultValue={r.label} maxLength={32} required aria-label={label + ' 名称'} placeholder="名称" />
   <input name={r.uid + 'v'} type="number" min="-99999" max="99999" defaultValue={r.value} required aria-label={label + ' 当前值'} />
   <input name={r.uid + 'm'} type="number" min="0" max="99999" defaultValue={r.limit ?? ''} aria-label={label + ' 上限'} placeholder="不限" />
   <button type="button" className="rc-icon" aria-label={'移除 ' + label} onClick={() => modify(k, lists[k].filter(x => x.uid !== r.uid))}><X /></button>
  </div>;
      })}
 </div>)}
 <label>背景、备注与旧版物品<textarea name="notes" maxLength={10000} rows={3} defaultValue={a.notes} placeholder="装备、特长、背景与其他说明…" /></label>
 <div className="rc-foot">{err && <div className="rc-error" role="alert">{err}</div>}<div className="rc-actions"><button type="button" onClick={cancel}>取消</button><button className="rc-main" type="submit" disabled={busy}><Check />{busy ? '同步中…' : '保存角色卡'}</button></div></div>
 </form>;
}
