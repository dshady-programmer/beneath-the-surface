import type { Run } from "./scenarios.ts"
import type { ExperimentResult } from "./simulation/experiments.ts"
import type { StrategyId } from "./simulation/types.ts"
import { STRATEGIES } from "./simulation/campaign.ts"

export function historyLimits(result:ExperimentResult,id:StrategyId) {
  const histories=result.details ?? result.incomplete
  const lengths=STRATEGIES.map(key=>histories?.[key]?.transitions.length ?? 0)
  return { common:Math.min(...lengths), individual:histories?.[id]?.transitions.length ?? 0 }
}

/** A frame moves the visual playhead. React only receives complete operations.
 * Derive position from a time origin, so missed frames never accumulate drift.
 * An injected tick without a timestamp denotes one requested interval. */
export function playback(publish:(n:number,playing:boolean)=>void,
  schedule:(fn:(timestamp?:number)=>void,ms:number)=>number=fn=>requestAnimationFrame(fn),
  clear:(id:number)=>void=id=>cancelAnimationFrame(id),
  paint:(position:number,last:number)=>void=()=>{}, now=()=>performance.now()) {
  let token=0, frame:number|undefined, position=0, limit=0, rate=1, origin=0, start=0
  let running=false, lastPublished=-1, wasPlaying=false
  function display() {
    paint(position,limit)
    const operation=Math.floor(position)
    if(lastPublished!==operation || running!==wasPlaying) {
      lastPublished=operation
      wasPlaying=running
      publish(operation,running)
    }
  }
  function stop() {
    token++
    if(frame!==undefined) clear(frame)
    frame=undefined
    running=false
  }
  function advance(time:number) {
    position=Math.min(limit,Math.max(position,start+(time-origin)*rate/1000))
  }
  function pause() {
    if(running) advance(now())
    stop()
    display()
  }
  return {
    stop,pause,
    seek(n:number,last:number) {
      stop()
      limit=last
      position=Math.min(last,Math.max(0,Math.trunc(n)))
      display()
    },
    play(n:number,last:number,speed:number) {
      const time=now()
      if(running) advance(time)
      else if(Math.floor(position)!==n) position=n
      stop()
      limit=last
      position=Math.min(position,last)
      start=position
      rate=speed
      origin=time
      running=position<limit
      const current=token
      const tick=(timestamp?:number)=>{
        if(current!==token) return
        if(timestamp===undefined) position=Math.min(limit,position+1)
        else advance(timestamp)
        running=position<limit
        display()
        if(running && current===token) frame=schedule(tick,1000/speed)
      }
      display()
      if(running) frame=schedule(tick,1000/speed)
    },
  }
}

/** One browser task. Calibrate the next bounded call from measured throughput.
 * Returning to the caller yields to paint. A single unit can exceed the target.
 */
export function computeSlice(runner:Run["runner"],now=()=>performance.now()) {
  const start=now()
  let units=8
  for(let calls=0;calls<200 && runner.progress.status==="running";calls++){
    const before=now()
    runner.advance(units,runner.progress.work)
    const end=now()
    if(end-start>=10) break
    units=Math.max(1,Math.min(128,Math.floor(units*1.5/Math.max(.1,end-before))))
  }
}
