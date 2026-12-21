import { useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"
import type { Belief } from "./simulation/types.ts"
import { beliefMean, beliefVariance } from "./simulation/posterior.ts"
import { normalPdf, compensatedSum } from "./simulation/probability.ts"
import { fmt } from "./labels.ts"

export function Table({heads,rows,label}:{heads:string[],rows:ReactNode[][],label:string}) {
  return <div className="scroll" tabIndex={0} role="region" aria-label={label}>
    <table aria-label={label}><thead><tr>{heads.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r,i)=><tr key={i}>{r.map((v,j)=>j===0?<th scope="row" key={j}>{v}</th>:<td key={j} className={typeof v==="string" && /^-?[0-9.,e+-]+$/.test(v)?"numeric":undefined}>{v}</td>)}</tr>)}</tbody>
    </table></div>
}

const colors=["#565048","#92410e","#215b76","#39573d","#292721","#315775","#96451d"]
const patterns=["2 5","14 6","6 4","","12 4 2 4","9 5",""]
function mark(style:number,x:number,y:number) {
  if (style===0) return <circle cx={x} cy={y} r={4}/>
  if (style===1) return <rect x={x-4} y={y-4} width={8} height={8}/>
  if (style===2) return <path d={`M${x} ${y-5}l5 9h-10Z`}/>
  if (style===3) return <path d={`M${x} ${y-5}l5 5-5 5-5-5Z`}/>
  return null
}

type Series={name:string,values:number[],style:number,annotation?:string}
export function Plot({title,axis="Operation",xs,series,ceiling,animationKey}:{title:string,axis?:string,xs:number[],series:Series[],ceiling?:number,animationKey?:number}) {
  const ref=useRef<HTMLDivElement>(null)
  const [width,setWidth]=useState(500)
  const [show,setShow]=useState(false)
  useEffect(()=>{
    const observer=new ResizeObserver(([item])=>setWidth(Math.max(220,Math.floor(item.contentRect.width))))
    observer.observe(ref.current!)
    return ()=>observer.disconnect()
  },[])
  const values=series.flatMap(s=>s.values)
  const max=ceiling??Math.max(0,...values),min=Math.min(0,...values)
  const scale=Math.max(Math.abs(min),Math.abs(max)) || 1
  const low=min/scale,high=max/scale || (min===0?1:0)
  const origin=ceiling && ceiling<1e4 && ceiling>=.1 ? 60 : 88
  const x=(i:number)=>origin+(width-origin-37)*i/Math.max(xs.length-1,1)
  const y=(v:number)=>16+180*(high-v/scale)/(high-low)
  const tick=(v:number)=>Number(v.toPrecision(3)).toString()
  const indices=ceiling ? Array.from({length:width>=510?5:3},(_,i)=>i*(xs.length-1)/(width>=510?4:2)) : Array.from(new Set([0,...(width>400?[Math.floor((xs.length-1)/2)]:[]),xs.length-1]))
  return <figure className="plot">{!ceiling && <h3>{title}</h3>}
    <div className="legend">{series.map(({name,style,annotation},i)=><span key={i}>
      <svg width="44" height="16" aria-hidden="true" fill={colors[style]}>
        <path d="M0 9H42" stroke={colors[style]} strokeWidth="2" strokeDasharray={patterns[style]}/>{!ceiling && mark(style,21,9)}
      </svg> {name}{annotation && <span className="parameters">{annotation}</span>}</span>)}</div>
    <div ref={ref}><svg width="100%" height="253" role="img" aria-label={title+" by "+axis+". "+series.map(s=>s.name).join(" and ")+". Open the numerical table for values."} className="chart">
      {[0,1,2,3,4].map(i=>{
        const v=(high*(4-i)/4+low*i/4)*scale
        return <g key={i}><path d={`M${origin-4} ${16+i*45}H${width-37}`} stroke="#d4c9b7"/>
          <text x={origin-9} y={22+i*45} textAnchor="end" fontSize="16">{tick(v)}</text></g>
      })}
      {ceiling && <>
        <path d={`M${origin} 16V196H${width-37}`} fill="none" stroke="currentColor"/>
        <text transform="translate(14 108) rotate(-90)" textAnchor="middle" fontSize="16">Density</text>
        {indices.map(i=><path key={i} d={`M${x(i)} 196v5`} stroke="currentColor"/>)}
      </>}
      {indices.map(i=><text key={i} x={x(i)} y="219" fontSize="16" textAnchor={ceiling && tick(xs[i]).length<=6?"middle":i===xs.length-1?"end":"middle"}>{tick(xs[i])}</text>)}
      <text x={width/2} y="246" textAnchor="middle" fontSize="16">{axis}</text>
      {series.map(({values,style},j)=><g key={j+"-"+animationKey} className={animationKey!==undefined?"advancing":undefined} fill={colors[style]}>
        {ceiling && j===1 && <polygon fillOpacity=".16" points={x(0)+","+y(0)+" "+values.map((v,i)=>x(i)+","+y(v)).join(" ")+" "+x(values.length-1)+","+y(0)}/>}
        <polyline points={values.map((v,i)=>x(i)+","+y(v)).join(" ")} fill="none" stroke={colors[style]}
          strokeDasharray={patterns[style]} strokeWidth={style===4?1.6:2.4}/>
        {!ceiling && values.map((v,i)=>i%Math.ceil(values.length/5)===0?<g key={i}>{mark(style,x(i),y(v))}</g>:null)}
      </g>)}
    </svg></div>
    <details onToggle={e=>setShow(e.currentTarget.open)}><summary>View numerical table</summary><div className="annotation">
      {show && <Table label={title} heads={[axis,...series.map(s=>s.name)]}
        rows={xs.map((v,i)=>[fmt(v),...series.map(s=>fmt(s.values[i]))])}/>}</div></details>
  </figure>
}

export function moments(b:Belief) {
  try {
    const variance=beliefVariance(b)
    return [fmt(beliefMean(b)),fmt(variance),fmt(Math.sqrt(variance))]
  } catch { return ["Outside numerical range","Unavailable","Unavailable"] }
}

export function Density({a,b,labels=["Normal","Mixture"]}:{a:Belief,b:Belief,labels?:string[]}) {
  const components=[a,b].map(belief=>belief.kind==="normal"?[{distribution:belief.distribution,logWeight:0}]:
    belief.components.filter(c=>c.logWeight!==-Infinity))
  const all=components.flat().map(c=>c.distribution)
  const left=Math.min(...all.map(d=>d.mean-4*Math.sqrt(d.variance)))
  const right=Math.max(...all.map(d=>d.mean+4*Math.sqrt(d.variance)))
  const step=(right-left)/400
  const xs=Array.from({length:401},(_,i)=>left+step*i)
  // With fewer than four samples per SD, omit the figure instead of
  // drawing a false peak. Moment calculations do not depend on this grid.
  let plot=<p className="warning">A peak is too narrow to draw reliably at this scale. Use the table of estimates below.</p>
  if (step>0 && Number.isFinite(step) && xs.every((x,i)=>!i || x>xs[i-1]) &&
      all.every(d=>Math.sqrt(d.variance)>=step*4)) {
    try {
      const series=components.map((group,i)=>({name:labels[i],style:i===0?1:3,
        values:xs.map(x=>compensatedSum(group.map(({distribution:d,logWeight})=>
          Math.exp(logWeight)*normalPdf(x,d.mean,d.variance))))}))
      if (series.every(s=>s.values.every(Number.isFinite))) {
        plot=<Plot title="Probability density" axis="Mean grade (g/t)" xs={xs} series={series}/>
      }
    } catch { /* Rendering limitations do not invalidate an experiment. */ }
  }
  return <>{plot}<p className="note">Each curve shows possible values for the block’s average grade. The area between two grades under a curve gives the probability of that range. The chart extends four standard deviations each way for each bell curve, so very small probabilities can be hard to see.</p>
    <Table label="Belief moments" heads={["Belief","Mean (g/t)","Variance (g/t)²","SD (g/t)"]}
      rows={[[labels[0],...moments(a)],[labels[1],...moments(b)]]}/></>
}
