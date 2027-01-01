import { useEffect, useRef, useState, FormEvent } from 'react';
import { Check, Link2, X, Copy, ExternalLink, LoaderCircle } from 'lucide-react';
const admin = 'http://127.0.0.1:9200/';
const port = location.port || '80';
const local = /^(?:localhost\.?|127\..+|\[::1\])$/i.test(location.hostname);
function publicURL(value: string) {
  const raw = value.trim();
  if (!/^https:\/\//i.test(raw) || /[\s\\@?#]/.test(raw)) return '';
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (url.protocol !== 'https:' || url.username || url.password || url.port === '9200' || url.pathname !== '/') return '';
    if (!host.includes('.') || host.length > 253 || /(^|\.)(localhost|local|lan|internal|home|arpa|localdomain|invalid|example)$/.test(host)) return '';
    if (/^\d+(?:\.\d+){3}$/.test(host) || host.split('.').some(p => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p))) return '';
    return url.origin;
  } catch {
    return '';
  }
}
async function instance(origin: string, signal: AbortSignal) {
  // Do not send a room code, identity, character sheet or cookies to an unverified URL.
  const r = await fetch(origin + '/api/instance', {
    method: 'GET',
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal
  });
  if (!r.ok || !r.headers.get('Content-Type')?.startsWith('application/json')) throw Error();
  const data = await r.json();
  if (typeof data.instance !== 'string' || !/^[0-9a-f]{32}$/.test(data.instance)) throw Error();
  return data.instance as string;
}
export function HostNote({
  inRoom
}: {
  inRoom: boolean;
}) {
  if (!local) return null;
  return <div className="hostnote"><span><b>{inRoom ? '本机主持' : '本机测试已就绪'}</b> · 端口 {port}</span>
 <span>{inRoom ? '异地玩家请用「邀请朋友」生成的链接。' : '可以在这里开房。邀请异地朋友时，需要 cpolar 的 HTTPS 公网地址。'}</span>
 <a href={admin} target="_blank" rel="noreferrer">cpolar 管理页<ExternalLink /></a></div>;
}
export function Invite({
  base,
  code,
  copy
}: {
  base: string;
  code: string;
  copy: (value: string, message: string) => Promise<void>;
}) {
  const direct = publicURL(base || location.origin);
  const dialog = useRef<HTMLDialogElement>(null),
    pending = useRef<AbortController | null>(null),
    manual = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(''),
    [checking, check] = useState(false),
    [err, warn] = useState(''),
    [ready, verified] = useState('');
  const [done, mark] = useState(false),
    [fallback, select] = useState(false);
  function reset() {
    pending.current?.abort();
    pending.current = null;
    check(false);
    warn('');
    verified('');
    mark(false);
    select(false);
  }
  useEffect(() => () => {
    pending.current?.abort();
  }, []);
  if (direct) return <button className="btn" onClick={() => copy(direct + '/#join=' + code, '已复制邀请链接')}><Link2 />复制邀请链接</button>;
  function start() {
    reset();
    dialog.current!.showModal();
  }
  async function verify(e: FormEvent) {
    e.preventDefault();
    if (checking) return;
    const origin = publicURL(value);
    if (!origin) {
      warn('请粘贴以 https:// 开头的公网域名。127.0.0.1、管理页、内网 IP 和带邀请码的链接都不能用。');
      return;
    }
    const ctrl = new AbortController();
    pending.current = ctrl;
    check(true);
    warn('');
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const [here, there] = await Promise.all([instance('', ctrl.signal), instance(origin, ctrl.signal)]);
      if (pending.current !== ctrl) return;
      if (here !== there) {
        warn('这个网址连到了另一台骰房。请核对隧道的本地地址和端口。');
        return;
      }
      setValue(origin);
      verified(origin + '/#join=' + code);
    } catch {
      if (pending.current === ctrl) warn('无法确认此网址连到了当前骰房。请检查隧道是否在线、端口是否为 ' + port + '，并用手机流量打开公网首页测试。');
    } finally {
      clearTimeout(timer);
      ctrl.abort();
      if (pending.current === ctrl) {
        pending.current = null;
        check(false);
      }
    }
  }
  async function send() {
    if (!ready) return;
    try {
      await navigator.clipboard.writeText(ready);
      mark(true);
      select(false);
    } catch {
      select(true);
      manual.current?.select();
    }
  }
  return <>
 <button className="btn" onClick={start}><Link2 />邀请朋友</button>
 <dialog className="invitepop" ref={dialog} onClose={reset} aria-labelledby="invite-title">
 <div className="line"><h2 id="invite-title"><Link2 />邀请异地朋友</h2><button className="endinvite" aria-label="关闭邀请" onClick={() => dialog.current?.close()}><X /></button></div>
 {!ready ? <form onSubmit={verify}>
 {local ? <><p>保留当前房间。朋友打开 127.0.0.1 只会连到自己的电脑。</p>
 <div className="inviteguide">
 <div><b>1</b><span>在 <a href={admin} target="_blank" rel="noreferrer">cpolar 管理页<ExternalLink /></a> 确认 HTTP 隧道的「本地地址」为 <strong>{port}</strong>。没有隧道时，选「隧道管理 → 创建隧道」。</span></div>
 <div><b>2</b><span>在「状态 → 在线隧道列表」复制这条隧道的 <strong>HTTPS</strong> 公网地址，粘贴到下方。</span></div>
 </div>
 <details className="polartip"><summary>管理页打不开，或 9200 拒绝连接？</summary>
 <p>请先在运行骰房的电脑上<a href="https://www.cpolar.com/download" target="_blank" rel="noreferrer">安装 Windows 版 cpolar</a>。骰房程序不含 cpolar。</p>
 <p>已安装时按 Win + R，输入 services.msc 并回车。右键 Cpolar Service，选「启动」或「重新启动」，再刷新管理页。只转发骰房端口 {port}，不要转发 9200。</p>
 </details></> : <p>请向开服的人索取当前骰房的 HTTPS 公网地址，并粘贴到下方。</p>}
 <label>HTTPS 公网地址<input type="text" inputMode="url" spellCheck={false} autoComplete="off" autoCapitalize="off" maxLength={400} value={value} placeholder="https://…" onChange={e => {
            reset();
            setValue(e.target.value);
          }} /></label>
 {err && <div role="alert" className="problem">{err}</div>}
 <button className="btn primary" disabled={!value.trim() || checking}>{checking ? <><LoaderCircle />正在检查连接…</> : <>检查并生成邀请链接</>}</button>
 <small>检查时不会发送邀请码或角色卡。也可以把公网地址和房间邀请码分开发给朋友。</small>
 </form> : <div>
 <div className="invitepass" role="status"><Check />该网址已连到当前骰房</div>
 <label>发给玩家的链接<input ref={manual} value={ready} readOnly onFocus={e => e.target.select()} /></label>
 <button className="btn primary" onClick={send}>{done ? <><Check />已复制邀请链接</> : <><Copy />复制邀请链接</>}</button>
 {fallback && <div role="alert" className="problem">浏览器无法自动复制，请手动复制上方的完整链接。</div>}
 <p>只发给本团玩家。隧道网址变更后，需要重新生成链接。</p>
 <button onClick={reset} className="editinvite">更换公网地址</button>
 </div>}
 </dialog></>;
}
