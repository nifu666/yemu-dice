import {useEffect,useRef,useState} from 'react'
import {Dice5,Map,Music,BookOpen,Mic,Swords,Library,Dices} from 'lucide-react'
import {Voice,type Request} from './voice'
import type {View} from './engine'
import {Board,Battle,Rules} from './table'
const tabs=['检定','地图','氛围','记录','语音','战斗','规则']
const icons=[Dice5,Map,Music,BookOpen,Mic,Swords,Library]
type Row={at:number,kind:string,who:string,text:string}
function asData(file:File){
 return new Promise<string>((resolve,reject)=>{
 const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('读取失败'));reader.readAsDataURL(file)
 })
}
function useMedia(kind:string,rev:number,request:Request){
 const [source,set]=useState(''),[error,warn]=useState('')
 const [tries,retry]=useState(0)
 useEffect(()=>{
  let cancelled=false
  set('');warn('')
  if(rev)request('media',{kind}).then(r=>{if(!cancelled)set(r.data)}).catch(()=>{if(!cancelled)warn('加载失败，点击重试')})
  return ()=>{cancelled=true}
 },[rev,tries])
 return {source,error:error&&<button onClick={()=>retry(tries+1)}>{error}</button>}
}
export function Studio({room,request,action,online}:{room:View,request:Request,action:(op:string,params:Record<string,unknown>)=>Promise<View>,online:boolean}){
 const [tab,open]=useState(-1),[err,warn]=useState(''),[pending,wait]=useState(false)
 const kp=!!room.people.find(p=>p.id===room.me)?.kp
 const s=room.stage
 const [uid,select]=useState(''),[secret,hide]=useState(false),[result,show]=useState('')
 const card=room.cards?.find(c=>c.uid===uid)||room.cards?.[0]
 const [piece,choose]=useState(room.me),[draft,edit]=useState(false),[fog,cover]=useState(true),[brush,size]=useState(10)
 const canvas=useRef<HTMLCanvasElement>(null),original=useRef<HTMLCanvasElement|null>(null)
 const map=useMedia('map',s.map,request),music=useMedia('music',s.music,request)
 const player=useRef<HTMLAudioElement>(null),[listen,enable]=useState(false),[volume,level]=useState(35)
 const [rows,log]=useState<Row[]>([]),[note,write]=useState(''),[filter,find]=useState('')
 function run(job:()=>Promise<unknown>){
  wait(true);warn('')
  job().catch(e=>warn(e.message)).finally(()=>wait(false))
 }
 useEffect(()=>{
  if(tab!==3)return
  let cancelled=false
  request('history').then(r=>{if(!cancelled)log(r.rows)}).catch(()=>{if(!cancelled)warn('日志读取失败，请重新打开')})
  return ()=>{cancelled=true}
 },[tab,room.journalRev])
 function sync(on:boolean){
  const a=player.current
  if(!a)return; a.volume=volume/100
  if(!on||!music.source||!s.playing){a.pause();return}
  if(a.duration){
   const target=((s.time-s.start+s.pos)/1000)%a.duration
   if(a.paused||Math.abs(a.currentTime-target)>2)a.currentTime=target
  }
  if(a.paused)a.play().catch(()=>{enable(false);warn('请再次点击收听，或检查 MP3 是否有效')})
 }
 useEffect(()=>sync(listen),[s.time,music.source,volume,listen])
 async function loadImage(file:File){
  if(file.size>20000000||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('请选择 20 MB 以内的 JPG、PNG 或 WebP')
  const img=await createImageBitmap(file)
  const src=document.createElement('canvas'),dst=canvas.current!
  const k=Math.min(1,1800/Math.max(img.width,img.height))
  src.width=dst.width=Math.max(1,img.width*k);src.height=dst.height=Math.max(1,img.height*k)
  src.getContext('2d')!.drawImage(img,0,0,src.width,src.height);img.close()
  original.current=src;edit(true);reset(true)
 }
 function reset(mask:boolean){
  const c=canvas.current!,ctx=c.getContext('2d')!
  ctx.fillStyle='#142e2d';ctx.fillRect(0,0,c.width,c.height)
  if(!mask)ctx.drawImage(original.current!,0,0)
 }
 function paint(e:React.PointerEvent<HTMLCanvasElement>){
  const c=e.currentTarget,r=c.getBoundingClientRect(),ctx=c.getContext('2d')!
  ctx.save();ctx.beginPath();ctx.arc((e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height,c.width*brush/100,0,Math.PI*2);ctx.clip()
  if(fog)ctx.drawImage(original.current!,0,0)
  else{ctx.fillStyle='#142e2d';ctx.fillRect(0,0,c.width,c.height)}
  ctx.restore()
 }
 const send=(op:string,p:Record<string,unknown>)=>run(()=>action(op,p))
 const stage=(fields:Record<string,unknown>)=>run(()=>action('stage',fields))
 const filtered=rows.filter(r=>(r.kind+r.who+r.text).includes(filter))
 function save(){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\ufeff',room.label,'\n',...filtered.map(r=>new Date(r.at).toLocaleString('zh-CN')+' 【'+r.kind+'】'+r.who+'　'+r.text+'\n')],{type:'text/plain'}))
  a.download='跑团日志-'+Date.now()+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
 }
 return <section className="studio panel" data-tool={tab}>
 <div className="tools dock"><button aria-pressed={tab===-1} onClick={()=>{open(-1);warn('')}}><Dices/>骰盘</button>{tabs.map((name,i)=>{const Icon=icons[i];return <button key={name} aria-expanded={tab===i} title={name} onClick={()=>{open(tab===i?-1:i);warn('')}}><Icon size={17}/>{name}{i===2&&s.playing?' ♪':''}</button>})}</div>
 {err&&<strong role="alert">{err}</strong>}
 <div hidden={tab!==0}>
 <h2>COC · 百分骰检定</h2>
 {!card?<p>先在下方新建或导入角色卡。</p>:<>
 <div className="tools"><select aria-label="检定角色" value={card.uid} onChange={e=>{select(e.target.value);show('')}}>{room.cards?.map(c=><option key={c.uid} value={c.uid}>{c.data.name}</option>)}</select>
 {kp&&<button aria-pressed={secret} onClick={()=>{hide(!secret);show('')}}>{secret?'KP 暗骰 · 切为公开':'公开检定 · 切为暗骰'}</button>}</div>
 <p>{secret?'仅 KP 可见':'点击即公开角色、检定项、目标值和结果'} · 1D100</p>
 <b aria-live="polite">{result}</b>
 {(['skills','attrs','tracks'] as const).map(group=><div key={group} className="tools">{card.data[group].map(f=><button key={f.label} disabled={pending||f.value<0} onClick={()=>run(async()=>{
 const r=await action(secret?'hiddenRoll':'roll',{action:globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),uid:card.uid,stamp:card.stamp,group,check:f.label})
 const hit=(secret?r.hiddenRolls:r.rolls)![0];show((secret?'暗骰 ':'公开 ')+hit.total+' · '+hit.what)
 })}>{f.label} {f.value}</button>)}</div>)}</>}
 </div>
 <div hidden={tab!==1}>
 {kp&&<><label>准备地图 · 仅本机预览 <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f)run(()=>loadImage(f));e.target.value=''}}/></label>
 <div hidden={!draft}>
 <div className="tools"><button onClick={()=>reset(false)}>全部揭开</button><button onClick={()=>reset(true)}>全部遮住</button>
 <button aria-pressed={fog} onClick={()=>cover(!fog)}>{fog?'画笔 · 揭开':'画笔 · 遮住'}</button><input aria-label="画笔半径" type="range" min="1" max="30" value={brush} onChange={e=>size(+e.target.value)}/></div>
 <canvas ref={canvas} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);paint(e)}} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))paint(e)}}/>
 <div className="tools">{[false,true].map(keep=><button key={String(keep)} disabled={pending} onClick={()=>stage({kind:'map',data:canvas.current!.toDataURL('image/jpeg',.84),keep})}>{keep?'更新并保留棋子':'发布新图 · 重置棋子'}</button>)}<button onClick={()=>{edit(false);original.current=null;canvas.current!.width=1}}>关闭预览</button></div>
 </div></>}
 {map.error}
 {(!s.map||map.source)&&<Board key={s.epoch||0} room={room} kp={kp} send={send} src={map.source}/>}
 </div>
 <div hidden={tab!==5}><Battle room={room} kp={kp} send={send}/></div>
 <div hidden={tab!==6}><Rules/></div>
 <Voice music kp={kp} visible={tab===2} room={room} request={request} online={online}/>
 <div hidden={tab!==2}>
 <audio ref={player} src={music.source||undefined} loop preload="auto" onLoadedMetadata={()=>sync(listen)}/>
 {kp&&<label>选择有权分享的 MP3（最多 10 MB） <input type="file" accept=".mp3,audio/mpeg" onChange={e=>{const f=e.target.files?.[0];if(f)run(async()=>{if(f.size>10000000)throw Error('文件超过 10 MB');await action('stage',{kind:'music',data:(await asData(f)).replace(/^data:[^;]*;/,'data:audio/mpeg;')})});e.target.value=''}}/></label>}
 {music.error}
 <div className="tools">{!s.music?'等待 KP 上传音轨':<>
 {kp&&<><button onClick={()=>stage({kind:'play',play:!s.playing})}>{s.playing?'全房暂停':'全房播放'}</button><button onClick={()=>stage({kind:'play',play:true,reset:true})}>从头播放</button><button onClick={()=>stage({kind:'music',data:''})}>移除音轨</button></>}
 <button aria-pressed={listen} onClick={()=>{enable(!listen);sync(!listen)}}>{listen?'本机静音':'本机收听'}</button>
 <label>音量 <input type="range" value={volume} onChange={e=>level(+e.target.value)}/></label>{s.playing?'循环播放中':'已暂停'}</>}</div>
 </div>
 <div hidden={tab!==3}>
 {kp&&<form className="tools" onSubmit={e=>{e.preventDefault();run(async()=>{await action('note',{text:note});write('')})}}><input placeholder="写下公开剧情或玩家选择" maxLength={500} required value={note} onChange={e=>write(e.target.value)}/><button disabled={pending}>记入剧情</button></form>}
 <div className="tools"><input placeholder="搜索公开记录" value={filter} onChange={e=>find(e.target.value)}/><button onClick={save} disabled={!filtered.length}>导出当前 {filtered.length} 条</button></div>
 <small>最近 2000 条 · 不含暗骰、私聊或语音 · 关房前请导出</small>
 <div className="ledger">{filtered.slice().reverse().map((r,i)=><p key={i}><small>{new Date(r.at).toLocaleTimeString()} · {r.kind} · {r.who}</small><br/>{r.text}</p>)}</div>
 </div>
 <Voice visible={tab===4} room={room} request={request} online={online}/>
 {pending&&<small>正在同步…</small>}
 </section>
}
