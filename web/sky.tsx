/** Decorative night sky, drawn locally. All positions are stable between room polls. */
import {memo} from 'react'
export const Sky=memo(function Sky(){
 return <svg className="sky" viewBox="0 0 1600 980" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
 <defs>
 <linearGradient id="dusk" x2="0" y2="1"><stop stopColor="#051e23"/><stop offset=".56" stopColor="#12463f"/><stop offset="1" stopColor="#64917b"/></linearGradient>
 <radialGradient id="haze"><stop stopColor="#ffdb92" stopOpacity=".35"/><stop offset="1" stopColor="#f0d391" stopOpacity="0"/></radialGradient>
 <path id="pine" d="M0 0l-6 18 3-2-8 15 6-2-11 18 7-3-11 20 17-6v12h6V58l17 6-11-20 7 3L5 29l6 2-8-15 3 2Z"/>
 </defs>
 <path fill="url(#dusk)" d="M0 0H1600V980H0z"/>
 <circle cx="1370" cy="220" r="320" fill="url(#haze)"/>
 <g stroke="#eac380" fill="none" opacity=".28">
 {[185,197,294,460].map(r=><circle key={r} cx="1370" cy="220" r={r}/>)}
 <path d="M0 150l104 80 68-23 67 102 132-73M104 230l-33 119 168-40M1150 450l180 62 85-68 105 38 80-100"/>
 </g>
 <g fill="#ffe1a2">
 {Array.from({length:240},(_,i)=><circle key={i} cx={(i*937)%1600} cy={(i*i*17+i*43)%715} r={i%5*.3+.45} opacity={.25+i%6*.12}/>)}
 {[[104,230],[172,207],[239,309],[71,349],[1330,512],[1415,444],[1520,482],[1370,35],[1185,220],[1555,220],[1370,405]].map(([x,y])=><path key={x+'-'+y} transform={'translate('+x+' '+y+')'} d="M0-11L2-2 9 0 2 2 0 11-2 2-9 0-2-2Z"/>)}
 <path d="M1383 147a74 74 0 1 0 56 101 67 67 0 0 1-56-101"/>
 </g>
 {[0,1,2].map(i=>{
 const hill=(x:number)=>550+i*124+170*Math.sin(x/520)+32*Math.sin(x/75+i*2)+14*Math.cos(x/29)
 return <g key={i} fill={['#21524a','#123e37','#082c2a'][i]}>
 <path d={'M0 980 '+Array.from({length:201},(_,j)=>'L'+j*8+' '+hill(j*8)).join(' ')+'V980Z'}/>
 {Array.from({length:190},(_,j)=>{const x=j*9,h=(i+1)*(.16+((j*171)%31)/60);return <use key={j} href="#pine" transform={'translate('+x+' '+(hill(x)-49*h)+') scale('+h+')'}/>})}
 </g>})}
 </svg>
})
