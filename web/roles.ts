import { z } from 'zod';
const txt = (n: number) => z.string().max(n);
const num = z.number().int().min(-99999).max(99999);
const field = z.object({
  label: txt(32).trim().min(1),
  value: num,
  limit: num.nullable()
}).refine(x => x.limit === null || x.limit >= 0 && x.value >= 0 && x.value <= x.limit);
const fields = z.array(field).max(120).refine(a => new Set(a.map(x => x.label.toLowerCase())).size === a.length);
const goods = z.object({
  name: txt(60).trim().min(1),
  qty: z.number().int().min(0).max(99999),
  description: txt(300).default('')
});
export const shared = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{4,80}$/),
  rev: z.number().int().nonnegative().max(1e10),
  at: z.number().int().nonnegative().max(8640000000000000),
  name: txt(60).trim().min(1),
  player: txt(60),
  job: txt(80),
  age: txt(20),
  status: txt(100),
  notes: txt(10000),
  tracks: fields,
  attrs: fields,
  skills: fields,
  inventory: z.array(goods).max(120).default([])
});
export const actorSchema = shared.extend({
  secret: txt(10000),
  history: z.array(z.object({
    at: z.number(),
    text: txt(4000)
  })).max(60)
});
export const teamSchema = z.array(actorSchema).refine(a => new Set(a.map(x => x.id)).size === a.length);
export type Actor = z.infer<typeof actorSchema>;
export type PublicActor = z.infer<typeof shared>;
export type Item = Actor['tracks'][number];
export type Group = 'tracks' | 'attrs' | 'skills';
export const keys: Group[] = ['tracks', 'attrs', 'skills'];
export const labels = {
  tracks: '常用数值',
  attrs: '属性',
  skills: '技能'
};
export const newID = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const line = (label: string, value: number, limit: number | null = null) => ({
  label,
  value,
  limit
});
export function sample(light: boolean) {
  return light ? {
    tracks: [line('HP', 12, 12), line('SAN', 60, 99), line('MP', 12, 12), line('幸运', 50, 100)],
    attrs: ['力量 STR', '体质 CON', '体型 SIZ', '敏捷 DEX', '外貌 APP', '智力 INT', '意志 POW', '教育 EDU'].map((x, i) => line(x, [50, 60, 60, 50, 50, 50, 60, 50][i])),
    skills: ['侦查', '聆听', '图书馆使用', '心理学', '说服', '闪避', '急救', '潜行'].map((x, i) => line(x, [25, 20, 20, 10, 10, 25, 30, 20][i]))
  } : {
    tracks: [line('HP', 10, 10)],
    attrs: [] as Item[],
    skills: [] as Item[]
  };
}
export function blankActor(): Actor {
  return {
    id: newID(),
    rev: 0,
    at: 0,
    name: '',
    player: '',
    job: '',
    age: '',
    status: '',
    notes: '',
    secret: '',
    history: [],
    inventory: [],
    ...sample(true)
  };
}
export const cardText = (entry: Actor) => '夜幕角色卡1 ' + JSON.stringify(shared.parse(entry));
export const cardFile = (entry: Actor) => JSON.stringify({
  format: 'night-card-1',
  character: shared.parse(entry)
}, null, 2);
export function decode(input: string): PublicActor {
  const raw = input.trim().replace(/^夜幕角色卡1\s*/, '');
  if (!raw || raw.length > 512000) throw Error();
  const data = JSON.parse(raw);
  return shared.parse(data?.format === 'night-card-1' ? data.character : data);
}
export const showValue = (field: Item) => field.value + (field.limit == null ? '' : '/' + field.limit);
export function diff(prev: Actor, next: PublicActor, includeSecret = false): string[] {
  const changes: string[] = [];
  for (const [k, label] of [['name', '角色名'], ['player', '玩家'], ['job', '职业'], ['age', '年龄'], ['status', '状态']] as const) {
    if (prev[k] !== next[k]) changes.push(label + ' ' + (prev[k] || '空') + ' → ' + (next[k] || '空'));
  }
  for (const key of keys) {
    const old = prev[key],
      now = next[key];
    for (const f of now) {
      const before = old.find(x => x.label === f.label);
      if (!before) changes.push('新增 ' + f.label + ' ' + showValue(f));else if (showValue(before) !== showValue(f)) changes.push(f.label + ' ' + showValue(before) + ' → ' + showValue(f));
    }
    for (const f of old) if (!now.some(x => x.label === f.label)) changes.push('移除 ' + f.label + ' ' + showValue(f));
    if (now.length === old.length && now.every(x => old.some(y => y.label === x.label)) && now.some((x, i) => x.label !== old[i].label)) changes.push(labels[key] + '顺序调整');
  }
  if (prev.notes !== next.notes) changes.push('角色背景与物品已修改');
  if (includeSecret && 'secret' in next && prev.secret !== next.secret) changes.push('KP 私密备注已修改');
  return changes;
}
export function record(prev: Actor | undefined, next: Actor, reason: string) {
  const at = Date.now();
  const log = prev ? diff(prev, next, true).join('，') : '';
  const text = (reason + (log ? ' · ' + log : '')).slice(0, 4000);
  const fromImport = (reason === '导入角色' || reason === '导入更新') && next.rev > (prev?.rev || 0);
  return {
    ...next,
    rev: fromImport ? next.rev : Math.max(prev?.rev || 0, next.rev) + 1,
    at: fromImport ? next.at : at,
    history: [{
      at,
      text
    }, ...(prev?.history || [])].slice(0, 60)
  };
}
export function saveFile(a: Actor) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([cardFile(a)], {
    type: 'application/json'
  }));
  link.download = '角色卡-' + a.name.replace(/[\\/:*?"<>|]/g, '_') + '-v' + a.rev + '.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
