import {useEffect,useRef,useState} from 'react'
import type {View} from './engine'
export type Request=(op:string,fields?:Record<string,unknown>)=>Promise<any>
type Peer={id:string,mic:boolean}
export function Voice({room,request,online,visible,music=false,kp=false}:{music?:boolean,kp?:boolean,visible:boolean,room:View,request:Request,online:boolean}){
 const [peers,set]=useState<Peer[]>([]),[mic,mute]=useState(false),[active,join]=useState(false),[err,warn]=useState('')
 const [device,pick]=useState('tab'),[inputs,list]=useState<MediaDeviceInfo[]>([]),[volume,level]=useState(50)
 const gain=useRef<GainNode|null>(null)
 const channel=music?'broadcast':'voice'
 async function devices(){
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true})
   stream.getTracks().forEach(t=>t.stop())
   list((await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput'&&d.deviceId))
  }catch{warn('读取设备需允许音频输入权限')}
 }
 const audio=useRef<AudioContext|null>(null),stream=useRef<MediaStream|null>(null),queue=useRef<number[]>([])
 function silence(){
  stream.current?.getTracks().forEach(t=>t.stop())
  stream.current=null; queue.current=[];mute(false)
 }
 function stop(){
  silence()
  if(audio.current){void audio.current.close();void request(channel,{off:true}).catch(()=>{})}
  audio.current=null;join(false);set([])
 }
 useEffect(()=>stop,[])
 useEffect(()=>{if(!online)stop()},[online])
 async function speak(){
  if(stream.current)return silence()
  const a=audio.current
  if(!a)return
  try{
   const s=music&&device==='tab'?await navigator.mediaDevices.getDisplayMedia({audio:true,video:true}):
    await navigator.mediaDevices.getUserMedia({audio:music?{deviceId:{exact:device},echoCancellation:false,noiseSuppression:false,autoGainControl:false}:{echoCancellation:true,noiseSuppression:true}})
   if(!s.getAudioTracks().length){s.getTracks().forEach(t=>t.stop());warn('没有收到音频轨道。请勾选分享音频，或改用虚拟声卡。');return}
   s.getVideoTracks().forEach(t=>{t.enabled=false;t.onended=silence})
   if(a!==audio.current||stream.current){s.getTracks().forEach(t=>t.stop());return}
   stream.current=s
   const input=a.createMediaStreamSource(s),node=a.createScriptProcessor(2048,1,1)
   node.onaudioprocess=e=>{
    if(stream.current!==s)return
    const samples=e.inputBuffer.getChannelData(0),step=a.sampleRate/16000
    for(let i=0;i<samples.length;i+=step)queue.current.push(Math.min(255,Math.max(0,Math.round(128+127*samples[Math.floor(i)]))))
    if(queue.current.length>12000)queue.current.splice(0,queue.current.length-12000)
   }
   input.connect(node);node.connect(a.destination);mute(true);warn('')
   s.getAudioTracks()[0].onended=silence
  }catch{silence();warn(music?'未能分享音频，请检查来源和浏览器权限。':'无法开麦，请使用 HTTPS 或本机页面，并允许麦克风权限。')}
 }
 async function start(){
  try{
   const a=new AudioContext();audio.current=a;await a.resume()
   if(audio.current!==a)return
   gain.current=a.createGain();gain.current.gain.value=music?volume/100:1;gain.current.connect(a.destination)
   join(true);warn('')
   let cursor:number|undefined
   const ends=new Map<string,number>()
   while(a===audio.current){
    const start=Date.now()
    const pcm=btoa(String.fromCharCode(...queue.current.splice(0)))
    const r=await request(channel,{cursor,pcm,mic:!!stream.current})
    if(a!==audio.current)return
    set(r.peers);cursor=r.cursor
    for(const f of r.frames){
     const bytes=atob(f.pcm)
     if(!bytes.length)continue
     const b=a.createBuffer(1,bytes.length,16000),samples=b.getChannelData(0)
     for(let i=0;i<bytes.length;i++)samples[i]=(bytes.charCodeAt(i)-128)/128
     const src=a.createBufferSource();src.buffer=b;src.connect(gain.current!)
     const end=ends.get(f.by)||0
     if(end>a.currentTime+1)continue
     const when=end>a.currentTime?end:a.currentTime+.15
     src.start(when);ends.set(f.by,when+b.duration)
    }
    await new Promise(r=>setTimeout(r,200-(Date.now()-start)))
   }
  }catch{stop();warn('音频已断开，请重新加入。')}
 }
 if(!visible&&!active)return null
 if(music)return <div>
 <div className="tools"><b>实时音源</b>
 {!active?<button disabled={!online} onClick={start}>{kp?'启用音源分享':'收听实时音源'}</button>:<>
 {kp?<><select aria-label="实时音源" disabled={mic} value={device} onChange={e=>pick(e.target.value)}>
 <option value="tab">标签页 / 窗口音频</option>{inputs.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'输入设备 '+(i+1)}</option>)}</select>
 <button disabled={mic} onClick={devices}>列出输入设备</button>
 <button className="hotMic" aria-pressed={mic} onClick={speak}>{mic?'分享中 · 停止发送':'开始分享声音'}</button></>:<>
 <label>音量 <input type="range" value={volume} onChange={e=>{level(+e.target.value);if(gain.current)gain.current.gain.value=+e.target.value/100}}/></label>
 {peers.some(p=>p.mic)?'正在接收':'等待 KP 分享'}</>}
 <button onClick={stop}>{kp?'关闭音源分享':'停止收听'}</button></>}
 </div><small>{err||(kp?'先暂停本地音轨。请选择有权分享的音频，勾选共享音频，避免选择骰房本身。仅发送声音。列出输入设备需要麦克风授权。':'实时音源与本地音轨独立，可分别调音量。')}</small></div>
 return <><div className="tools">
 {!active?<button disabled={!online} onClick={start}>加入语音 · 先听</button>:<>
 <button className="hotMic" aria-pressed={mic} onClick={speak}>{mic?'正在发言 · 关麦':'打开麦克风'}</button>
 <button onClick={stop}>退出语音</button>
 {visible&&peers.map(p=><small key={p.id}>{room.people.find(x=>x.id===p.id)?.name} · {p.mic?'开麦':'收听'}</small>)}</>}
 </div><small>{err||'房间成员可加入收听。声音经开服电脑转发，不写入日志。建议戴耳机。'}</small></>
}
