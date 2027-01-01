import { shared, PublicActor } from './roles';
const mark = '\n\n【骰房道具】\n';
function equipment(a: PublicActor) {
  return a.inventory.length ? mark + a.inventory.map(g => g.name + ' × ' + g.qty + (g.description ? '　' + g.description : '')).join('\n') : '';
}
export function exportable(a: PublicActor) {
  const c = shared.parse(a);
  const withItems = c.notes + equipment(c);
  return {
    ...c,
    notes: withItems.length <= 10000 ? withItems : c.notes
  };
}
export function parseCards(input: string) {
  const raw = input.trim().replace(/^夜幕角色卡1\s*/, '');
  if (!raw || raw.length > 12000000) throw Error('请选择单张角色卡或队伍文件。');
  let obj: any;
  try {
    obj = JSON.parse(raw);
  } catch {
    throw Error('无法识别卡片。请粘贴完整的夜幕角色卡代码或选择 JSON 文件。');
  }
  let list: any[] = [];
  if (obj?.format === 'night-card-1') list = [obj.character];else if (obj?.format === 'night-party-1' && Array.isArray(obj.characters)) list = obj.characters;else if (Array.isArray(obj?.books)) list = obj.books.flatMap((b: any) => Array.isArray(b?.actors) ? b.actors : []);else if (Array.isArray(obj?.actors)) list = obj.actors;else list = [obj];
  if (!list.length) throw Error('文件中没有角色卡。');
  if (list.length > 500) throw Error('请改用单张角色卡文件。');
  return list.map(item => {
    const parsed = shared.safeParse(item);
    if (!parsed.success) throw Error('格式或数值范围不符合夜幕角色卡要求。请在原手册中导出单张卡片后重试。');
    const data = parsed.data,
      appendix = equipment(data);
    if (appendix && data.notes.endsWith(appendix)) data.notes = data.notes.slice(0, -appendix.length);
    return data;
  });
}
export function saveJSON(file: string, body: unknown) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(body, null, 2)], {
    type: 'application/json'
  }));
  link.download = file.replace(/[\\/:*?"<>|]/g, '_') + '.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export const one = (a: PublicActor) => saveJSON('角色卡-' + a.name + '-v' + a.rev, {
  format: 'night-card-1',
  character: exportable(a)
});
