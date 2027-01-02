import {useState,useRef} from 'react'
import type {View} from './engine'
export type Ink={by:string,pts:number[],width:number,color:string}
type Unit={id:string,name:string,owner:string,dex:number,hp:number,max:number,die:number,armor:number,atk:number,dodge:number,state:string}
export type Fight={units:Unit[],round:number,turn:number,acted?:boolean,rev:number,last?:string}
type Props={room:View,kp:boolean,send:(op:string,fields:Record<string,unknown>)=>void}
const rules=[
 ['建卡','属性与资源','常规调查员的 HP 上限取体质与体型之和除以 10，舍去小数。MP 取意志的五分之一。初始 SAN 等于意志，上限为 99 减克苏鲁神话技能。'],
 ['调查','什么时候掷骰','先说目的和办法。结果没有悬念时直接叙述。有风险时先确定难度和失败代价。关键线索可以直接给，让检定决定耗时、细节或是否惊动别人。'],
 ['调查','普通、困难、极难','D100 不超过技能即普通成功，半值和五分之一分别是困难和极难，向下取整。技能 63 对应 63、31、12。01 大成功，100 大失败，目标不足 50 时 96 起就大失败。'],
 ['调查','奖励骰与惩罚骰','每颗额外骰只换十位，个位共用。奖励取最低，惩罚取最高，00 配 0 读作 100。两种先互相抵消，一般最多保留两颗。'],
 ['调查','对抗与孤注一掷','一般对抗先比成功等级，同级看技能高低。普通检定失败后，换办法或付出更多代价才可能再试。先谈好再次失败的后果。战斗、理智和对抗检定不能这样重投。'],
 ['战斗','行动顺序与突袭','按 DEX 从高到低行动。同敏捷比较相应战斗技能。已准备好并打算开火的枪械按 DEX 加 50 排序。完全没察觉攻击时，先由 KP 裁定能否防御。'],
 ['战斗','闪避还是反击','双方都没成功就没有命中。闪避时攻击者必须成功且等级更高。反击时，攻击者成功且不低于反击方就命中。防守者成功并胜出才造成反击伤害。'],
 ['战斗','战技与围攻','先声明缴械、压制等目的。体格每小一级加一颗惩罚骰，差三级通常无法实施。对手本轮已经闪避或反击后，后续近战攻击者通常获得奖励骰。'],
 ['战斗','射击与伤害','基础射程内通常为普通难度，至两倍为困难，至四倍为极难。掩体可能引入惩罚骰。非穿刺近战极难命中通常取最大伤害，反击不享受这项加成。先扣护甲再扣 HP。'],
 ['救治','重伤与濒死','单次实际伤害达到最大 HP 的一半，标重伤、倒地并检定 CON 决定是否昏迷。一次达到最大 HP 则死亡。HP 归零会昏迷，若有重伤还会濒死，每轮做体质检定。'],
 ['救治','急救与医学','一般急救需在受伤一小时内，成功恢复 1 HP。医学通常恢复 1D3。濒死先急救稳定，再及时接受医学治疗。无重伤者通常每天恢复 1 HP，重伤按周检定恢复。'],
 ['追逐','速度与行动点','先以体质或驾驶技能做速度检定，失败减 1 MOV，极难成功及以上加 1。留下能参与追逐的人，最慢者每轮 1 点，其他人再加与最慢者的 MOV 差。'],
 ['追逐','地点与障碍','按敏捷行动。移动到下一地点通常花 1 点。危险地形可额外花行动点换奖励骰，失败处理伤害或延误。完全挡路的障碍要先突破。'],
 ['理智','SAN 检定','用当前 SAN 投百分骰。损失写作 0/1D6 时，成功不扣，失败扣 1D6，大失败按上限。单次损失至少 5 点再检定 INT，成功意味着理解了恐怖，进入临时性疯狂。'],
 ['理智','疯狂与发作','临时性疯狂通常持续 1D10 小时。游戏日内累计失去当天起始 SAN 的五分之一会进入不定性疯狂。SAN 为 0 则永久性疯狂。区分短时发作与后续潜在状态。'],
 ['神话','典籍与法术','初读先明确耗时、语言与理智代价，深入研究再处理知识收益。施法先核对具体说明的时间、MP、SAN 及额外条件，MP 不足时通常用 HP 补差。'],
 ['成长','幕间结算','为使用成功且允许成长的技能做标记。成长阶段分别投 D100，高于当前技能或超过 95 时通常增加 1D10。清掉标记，另记伤势、理智与未结线索。']
]
export function Rules(){
 const [q,search]=useState('')
 const list=rules.filter(row=>row.join(' ').toLowerCase().includes(q.trim().toLowerCase()))
 return <><h2>守秘人速查 · 第七版</h2><div className="tools"><input type="search" placeholder="查规则，如重伤、SAN、闪避" value={q} onChange={e=>search(e.target.value)}/><button onClick={()=>search('')}>全部</button>
 {Array.from(new Set(rules.map(r=>r[0]))).map(x=><button key={x} onClick={()=>search(x)}>{x}</button>)}</div>
 <small>根据 Version1810 整理 · 常用规则摘要，特殊情形由 KP 裁定</small>
 {!list.length&&<p>没有匹配的条目，试试更短的关键词。</p>}
 {list.map(([group,title,text])=><details key={title+q} open={!!q}><summary><em>{group}</em> {title}</summary><p>{text}</p></details>)}</>
}
export function Battle({room,kp,send}:Props){
 const f:Fight=room.stage.fight||{units:[],rev:0,round:0,turn:0}
 const current=f.units[f.turn]
 const [target,aim]=useState(''),[damage,amount]=useState(1)
 const [form,edit]=useState({name:'',owner:'',dex:50,hp:12,max:12,atk:40,dodge:25,die:3,armor:0})
 const act=(mode:string,data={})=>send('combat',{mode,rev:f.rev,...data})
 const fields={dex:'敏捷',hp:'HP',max:'上限',atk:'格斗',dodge:'闪避',die:'伤害骰 D',armor:'护甲'}
 return <><h2>{f.round?'第 '+f.round+' 轮 · '+current.name+' 行动':'近战准备'}</h2>
 <small>公开战斗副本，不回写角色卡。每人每轮一次简化近战，其他行动由 KP 裁定。</small>
 {kp&&!f.round&&<>
 <div className="tools">{room.cards?.map(c=><button key={c.uid} onClick={()=>{
 const d=c.data, hp=d.tracks.find(v=>/HP|生命|耐久/i.test(v.label))
 edit({name:d.name,owner:c.owner,dex:d.attrs.find(v=>/DEX|敏捷/i.test(v.label))?.value??50,hp:hp?.value??12,max:hp?.limit??hp?.value??12,atk:d.skills.find(v=>/格斗|斗殴/.test(v.label))?.value??25,dodge:d.skills.find(v=>/闪避/.test(v.label))?.value??25,die:3,armor:0})
 }}>填入 {c.data.name}</button>)}</div>
 <div className="tools"><input placeholder="调查员或敌人" maxLength={24} value={form.name} onChange={e=>edit({...form,name:e.target.value})}/>
 <select aria-label="操作者" value={form.owner} onChange={e=>edit({...form,owner:e.target.value})}><option value="">KP 控制</option>{room.people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
 <div className="tools">{(Object.keys(fields) as (keyof typeof fields)[]).map(k=><label key={k}>{fields[k]} <input type="number" style={{width:86}} value={form[k]} onChange={e=>edit({...form,[k]:+e.target.value})}/></label>)}
 <button onClick={()=>act('add',form)}>加入战斗</button><button disabled={f.units.length<2} onClick={()=>act('start')}>开始战斗</button></div></>}
 {f.units.map(u=><div className={current===u&&f.round?"tools turnNow":"tools fighter"} key={u.id}><b>{current===u&&f.round?'▶ ':''}{u.name}</b> DEX {u.dex} · HP {u.hp}/{u.max} · {u.state} · 甲 {u.armor} · 格斗 {u.atk} / 闪避 {u.dodge} · D{u.die}
 {kp&&!f.round&&<button onClick={()=>act('remove',{target:u.id})}>移除</button>}</div>)}
 {f.last&&<p role="status">{f.last}</p>}
 {!!f.round&&<div className="tools"><select aria-label="战斗目标" value={target} onChange={e=>aim(e.target.value)}><option value="">选择目标</option>{f.units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select>
 {(kp||current.owner===room.me)&&!f.acted&&<>{['dodge','atk'].map(x=><button key={x} disabled={!target||target===current.id} onClick={()=>act('attack',{target,defense:x})}>攻击 · 对方{x==='atk'?'反击':'闪避'}</button>)}</>}
 {kp&&<><button onClick={()=>act('next')}>下一位</button><label>扣血量（治疗填负数）<input style={{width:90}} type="number" value={damage} onChange={e=>amount(+e.target.value)}/></label><button disabled={!target} onClick={()=>act('adjust',{target,damage})}>调整目标 HP</button><button onClick={()=>{if(confirm('清空战斗列表？公开日志将保留。'))act('end')}}>结束战斗</button></>}</div>}</>
}
export function Board({room,kp,send,src}:{src:string}&Props){
 const s=room.stage
 const [pen,draw]=useState(true),[color,tint]=useState('#17564a'),[width,size]=useState(3),[piece,choose]=useState(room.me)
 const path=useRef<number[]>([]),[preview,show]=useState<number[]>([])
 const args={map:s.map||0,epoch:s.epoch||0}
 function point(e:React.PointerEvent<SVGSVGElement>){
 const r=e.currentTarget.getBoundingClientRect()
 const fit=(n:number)=>Math.min(1000,Math.max(0,Math.round(n*1000)))
 return [fit((e.clientX-r.left)/r.width),fit((e.clientY-r.top)/r.height)]
 }
 return <><div className="tools"><button aria-pressed={pen} onClick={()=>draw(true)}>画笔</button>
 <input aria-label="笔色" type="color" value={color} onChange={e=>tint(e.target.value)}/>
 <select aria-label="粗细" value={width} onChange={e=>size(+e.target.value)}>{[3,7,14].map(n=><option key={n} value={n}>{n} px</option>)}</select>
 <button onClick={()=>send('ink',{...args,mode:'undo'})}>撤销我的一笔</button>
 {kp&&<button onClick={()=>{if(confirm('清空所有人画的线条？'))send('ink',{...args,mode:'clear'})}}>清空笔迹</button>}
 <button aria-pressed={!pen} onClick={()=>draw(false)}>移动棋子</button>
 {kp&&<select value={piece} aria-label="选择棋子" onChange={e=>{choose(e.target.value);draw(false)}}>{room.people.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select>}
 {kp&&src&&<button onClick={()=>{if(confirm('移除底图、棋子及笔迹？'))send('stage',{kind:'map',data:''})}}>换回白板</button>}</div>
 <small>全房共享 · {pen?'松手后同步，最多 350 笔':'点击放置棋子'} · 发布新图会重置白板</small>
 <div className="board" style={{background:'white',aspectRatio:src?undefined:'16/10',border:'1px solid #bccac1'}}>
 {src&&<img src={src} alt="公开地图"/>}
 <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{position:'absolute',inset:0,width:'100%',height:'100%',touchAction:'none'}}
 onPointerDown={e=>{if(!e.isPrimary)return;const [x,y]=point(e)
 if(!pen){send('marker',{uid:piece,rev:s.map||0,x:x*10,y:y*10});return}
 e.currentTarget.setPointerCapture(e.pointerId);path.current=[x,y];show([x,y])}}
 onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return
 let pts=path.current
 if(pts.length>=318)pts=pts.filter((_,i)=>i%4<2)
 path.current=pts.concat(point(e));show(path.current)}}
 onPointerCancel={()=>{path.current=[];show([])}}
 onPointerUp={e=>{if(!path.current.length||!e.isPrimary)return
 send('ink',{...args,mode:'pen',pts:path.current.concat(point(e)),color,width});path.current=[];show([])}}>
 {[...(s.ink||[]),{pts:preview,width,color}].map((l,i)=>l.pts.length>0&&<polyline key={i} points={l.pts.join(' ')} stroke={l.color} strokeWidth={l.width} strokeLinecap="round" strokeLinejoin="round" fill="none"/>)}</svg>
 {room.people.map(m=>{const xy=s.pieces?.[m.id];return xy&&<span key={m.id} style={{left:xy[0]/100+'%',top:xy[1]/100+'%'}}>{m.name}</span>})}</div></>
}
