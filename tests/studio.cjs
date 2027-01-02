const assert=require('node:assert/strict'),R=require('react')
const {Studio}=require('../.build/studio.cjs')
const states=[]
let index=0
R.useState=value=>{
 const i=index++
 if(!(i in states))states[i]=value
 return [states[i],v=>states[i]=v]
}
R.useRef=current=>({current})
R.useEffect=()=>{}
const calls=[]
const room={me:'p',people:[{id:'p',name:'林夏',kp:false}],stage:{},cards:[{uid:'c',stamp:4,data:{name:'夏',skills:[{label:'侦查',value:60}],attrs:[],tracks:[]}}]}
function walk(x){
 if(!x?.props)return []
 return [x,...[x.props.children].flat(Infinity).flatMap(walk)]
}
function draw(){
 index=0
 return walk(Studio({room,online:true,action:async(op,fields)=>{
 calls.push({op,fields})
 return {rolls:[{total:32,what:'成功'}],hiddenRolls:[{total:12,what:'极难成功'}]}
 }}))
}
const btn=label=>draw().find(x=>x.type==='button'&&[x.props.children].flat().includes(label))
async function check(){
 assert.equal(btn("骰盘").props["aria-pressed"],true)
 btn("地图").props.onClick()
 assert.equal(btn("地图").props["aria-expanded"],true)
 btn("骰盘").props.onClick()
 assert.equal(btn("地图").props["aria-expanded"],false)
 btn('侦查').props.onClick()
 await new Promise(setImmediate)
 assert.equal(calls[0].op,'roll')
 assert.equal(calls[0].fields.check,'侦查')
 assert.equal(calls[0].fields.stamp,4)
 assert.equal(btn('全房播放'),undefined)
 assert.equal(btn('记入剧情'),undefined)
 assert.equal(draw().filter(x=>x.type==='canvas').length,0)
 room.people[0].kp=true
 btn('公开检定 · 切为暗骰').props.onClick()
 btn('侦查').props.onClick()
 await new Promise(setImmediate)
 assert.equal(calls[1].op,'hiddenRoll')
 assert.ok(btn('记入剧情'))
 assert.ok(btn('全部揭开'))
 console.log('Studio role and skill checks passed')
}
check().catch(e=>{console.error(e);process.exitCode=1})
