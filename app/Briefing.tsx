import { changes, defaults, numeric, presets } from "./scenarios.ts"
import type { Draft } from "./scenarios.ts"
import { fmt } from "./labels.ts"
import { Table } from "./Figures.tsx"

// These teaching prompts describe the original simulated cases. After edits,
// use only the active inputs. A renamed or depleted block may change the question.
export const investigations=[
  {
    question:"When should you question a promising survey?",
    situation:"Your exploration team recommends Block A. As the engineer planning extraction, you can follow that advice or spend a turn testing Block B. Staying with the first choice could leave a better opportunity unexplored.",
    watch:"Compare when each strategy first tries the alternative and whether new evidence shifts the survey estimate.",
    prediction:"Which strategy would you trust to change course if the observations challenge the survey?",
    reflection:"What might change if you started with less confidence in the survey?"
  },{
    question:"How much exploring is worthwhile when the survey looks dependable?",
    situation:"You’re preparing a plan around a survey that favours Block B. Sampling elsewhere takes an opportunity away from the recommended block. Yet one disappointing batch could tempt you to abandon a good plan.",
    watch:"Compare the early choices with the final allocation. Look for a distinction between a noisy batch and a lasting change in the estimated mean.",
    prediction:"Would you expect the strategy that follows the best estimate to give up many grams by exploring less?",
    reflection:"How would you respond to one low grade if the starting evidence were weaker?"
  },{
    question:"How much should one unusual batch change the plan?",
    situation:"The grade varies widely from one extraction to the next. You have to choose where the next load comes from. React too quickly and you may chase a chance observation. React too slowly and you could overlook a better block.",
    watch:"Follow the estimates over several extractions. Compare with the same settings and lower observation variance.",
    prediction:"Which strategy do you expect to be least affected by a run of unusually high or low observations?",
    reflection:"Would a less variable grade make it easier to tell the blocks apart?"
  },{
    question:"Is there still time to learn before the last extraction?",
    situation:"The operation is nearing the end of its extraction budget. You are responsible for the remaining choices. Every trial uses a turn that could have gone to the block that looks best today.",
    watch:"Count how many opportunities remain when a strategy first tests the other block. An early discovery leaves more time to use it.",
    prediction:"Do you expect exploring to pay off before this short run ends?",
    reflection:"Would your prediction change with more operations and the same reserves?"
  },{
    question:"Where will you go when a block runs out?",
    situation:"You’re scheduling two blocks with very different reserves. Block B can supply fewer loads. A promising estimate is useful only while enough rock remains for a full extraction.",
    watch:"Track the available tonnes and the moment a block leaves the choice set. Compare early allocation with the final split.",
    prediction:"Which strategy is most likely to use the limited supply before the budget runs out?",
    reflection:"Would additional reserves change which early decisions matter most?"
  },{
    question:"How should you divide the work when no single block can supply every load?",
    situation:"You are planning extraction across three blocks. Even a correctly identified high-grade block can run out. Choosing the wrong replacement can cost mineral on every remaining load.",
    watch:"Compare the actual allocation with the best feasible allocation for the same number of turns. That benchmark knows the true means and must obey the reserves.",
    prediction:"Which strategy will come closest to the informed benchmark once capacity matters?",
    reflection:"How would the benchmark change if one block could supply more loads?"
  }
]
function isCustom(draft:Draft) {
  return !presets[draft.origin] || changes(draft).some(key=>key!=="seed" && key!=="replications")
}

export function contextFor(draft:Draft) {
  if(!isCustom(draft)) return investigations[draft.origin]
  const q=numeric(draft.tonnes)
  const available=draft.blocks.filter(b=>numeric(b.reserve)>=q && q>0)
  const [a,b]=available
  const question=b?"Where would you take the first load of rock?":"How much can you learn from each extraction?"
  const describe=(block:Draft["blocks"][number])=>
    (block.name||"Unnamed block")+" ("+(block.mean||"estimate missing")+" g/t)"
  const opening="You decide where to dig. Each block is a separate part of the mine. "
  const situation=!a?"Each block must supply a whole load on its own. Check the tonnes per operation and the reserves before planning your first extraction.":
    opening+"In one operation you take "+fmt(q)+" tonnes of rock from one block. "+
    (b?"The survey gives you starting estimates for "+describe(a)+" and "+describe(b)+(available.length>2?", among others":"")+". ":
      "Only "+describe(a)+" can supply a full load. ")+
    "You learn how many grams of mineral each tonne contained on average only after you dig. The next load can be richer or poorer."+
    (b?" If you keep returning to the same place, you may miss richer rock elsewhere.":"")
  return {question,situation,
    watch:b?"Compare where each strategy digs first and how its next choice changes after a disappointing or unusually rich load.":"Follow how the estimate changes as more rock is measured. With only one available block, the strategies have no alternative to choose.",
    prediction:b?"Which strategy will make the best use of the remaining rock?":"How far do you expect the estimate to move from the survey value?",
    reflection:"What would you expect to change if each extraction gave a less variable measurement?"}
}

export function Conditions({draft}:{draft:Draft}) {
  const q=numeric(draft.tonnes)
  const valid=Number.isSafeInteger(q) && q>0
  return <>
    <p>Each strategy has up to <strong>{draft.budget || "—"} operations</strong> of <strong>{draft.tonnes || "—"} tonnes</strong> each. Only full loads count. The run ends earlier if none remain.</p>
    <Table label="Starting estimates and reserves" heads={["Block","Survey mean (g/t)","Reserve (t)","Full loads"]}
      rows={draft.blocks.map(b=>[b.name||"Unnamed",b.mean||"—",b.reserve||"—",valid && Number.isSafeInteger(numeric(b.reserve)) && numeric(b.reserve)>=0?fmt(Math.floor(numeric(b.reserve)/q)):"—"])}/>
  </>
}

export function Briefing({draft,expanded=false}:{draft:Draft,expanded?:boolean}) {
  const story=contextFor(draft)
  const modified=isCustom(draft) && !!presets[draft.origin]
  const full=<>
    <Conditions draft={draft}/>
    <p>Grade is the mineral content in grams per tonne (g/t). The survey gives an initial estimate, or prior. The strategies cannot see the true average. Each extraction updates the chosen block’s estimate using the grade of that load.</p>
    <p><strong>Your prediction.</strong> {story.prediction}</p>
  </>
  return <div className="briefing">
    {modified && <p className="note">Adapted from {presets[draft.origin].name}. The figures below reflect your edits.</p>}
    <p className="lead">{story.question}</p>
    <p>{story.situation}</p>
    <p><strong>What to investigate.</strong> {story.watch}</p>
    {expanded?full:<details><summary>Full scenario briefing</summary>{full}</details>}
    {modified && <details><summary>Original scenario description</summary><Briefing draft={defaults(draft.origin)} expanded/></details>}
  </div>
}
