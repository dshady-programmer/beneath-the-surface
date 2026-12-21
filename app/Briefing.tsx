import { changes, defaults, numeric, presets } from "./scenarios.ts"
import type { Draft } from "./scenarios.ts"
import { fmt } from "./labels.ts"
import { Table } from "./Figures.tsx"

// These teaching prompts describe the original simulated cases. After edits,
// use only the active inputs. A renamed or depleted block may change the question.
export const investigations=[
  {
    question:"When should you question a promising survey?",
    situation:"Your survey favours Block A. Its rock is expected to contain more valuable mineral per tonne on average. Testing Block B uses one operation, but relying on the survey alone could leave richer rock unexplored.",
    watch:"Check whether each strategy tries Block B and how the measured grades change its estimates.",
    prediction:"Which strategy would you trust to change course if the observations challenge the survey?",
    reflection:"How would a wider range of plausible grades for Block A affect how often each strategy tries Block B?"
  },{
    question:"How much exploring is worthwhile when the survey looks dependable?",
    situation:"Your team expects Block B to contain more mineral per tonne on average than Block A. Every operation in A leaves one fewer for B. A low grade in B could cast doubt on the survey, even if the next measurement is high.",
    watch:"Compare the first few choices with the total operations in each block. Look for a change in the estimate after an unusually low grade.",
    prediction:"Which strategy do you expect to spend the fewest extractions checking the less promising block?",
    reflection:"If you kept the survey estimates but changed how much grades vary between extractions, how often would each strategy leave Block B to test A?"
  },{
    question:"How much should one unusual batch change the plan?",
    situation:"Two equal quantities of rock from the same block can contain very different amounts of mineral. You must decide whether an unusually high grade is a reason to dig there again or a chance result.",
    watch:"Follow each estimate over several operations. Then reduce observation variance to see what changes when grades vary less.",
    prediction:"Which strategy will extract rock containing the most mineral in total when individual grades vary this much?",
    reflection:"How would more observations affect the accuracy of the estimated block averages when grades vary this much?"
  },{
    question:"Is there still time to learn before the last extraction?",
    situation:"Your team is down to its last few operations across two areas of the mine. The survey favours Block A. Testing Block B might reveal richer rock, but a late discovery leaves little time to use it.",
    watch:"Check when each strategy first tries Block B and how many extractions remain.",
    prediction:"Do you expect exploring to pay off before this short run ends?",
    reflection:"With twice as many operations and the same reserves, how would the strategies divide their operations between the two blocks?"
  },{
    question:"Where will you go when a block runs out?",
    situation:"You need to plan where to dig while supplies last. Block B has less rock than Block A. If you put off testing B, you could finish with valuable rock still there. If you use it all, you must switch to A for any remaining operations.",
    watch:"Track the tonnes left in B. Compare how early each strategy tries it and how many operations it completes there.",
    prediction:"Which strategy is most likely to use the limited supply before the budget runs out?",
    reflection:"If Block B had enough rock for more operations, how would each strategy use the extra rock?"
  },{
    question:"How should you divide the work when no single block has enough rock for every operation?",
    situation:"Three areas of the mine can supply rock, but none can cover the whole plan. Even if you knew which rock was richest, you would need a second source. Your choice of replacement affects the mineral content of the remaining extractions.",
    watch:"Compare each strategy with the oracle, a benchmark that knows each block’s true average grade and must respect the same limits on rock and operations.",
    prediction:"Which strategy will come closest to the oracle’s expected mineral total?",
    reflection:"How would the oracle allocate operations if you moved part of Block B’s reserve to Block C?"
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
  const question=b?"Where would you dig first?":"How much can you learn from each extraction?"
  const describe=(block:Draft["blocks"][number])=>
    (block.name||"Unnamed block")+" ("+(block.mean||"estimate missing")+" g/t)"
  const opening="You decide where to dig. Each block is a separate part of the mine. "
  const situation=!a?"Each operation must take all its rock from one block. Check the tonnes per operation and the reserves before planning your first extraction.":
    opening+"In one operation you take "+fmt(q)+(q===1?" tonne":" tonnes")+" of rock from one block. The survey estimates the average grams of valuable mineral per tonne (g/t). "+
    (b?"Compare "+describe(a)+" and "+describe(b)+(available.length>2?" with the other available blocks":"")+". ":
      "Only "+describe(a)+" has enough rock for one operation. ")+
    "You measure grade only after digging. The next measurement may be higher or lower."+
    (b?" If you keep returning to the same place, you may miss richer rock elsewhere.":"")
  return {question,situation,
    watch:b?"Compare the first choices and the estimates after each operation. Check which blocks can still support another operation.":"Compare the starting estimate with the updated one. Only one block has enough rock for an operation, so the strategies have no choice of location.",
    prediction:b?"Which strategy will make the best use of the remaining rock?":"How far do you expect the estimate to move from the survey value?",
    reflection:b?"If you changed the survey estimate for "+a.name+" alone, how would the strategies divide their operations among the available blocks?":
      "How would greater variation in grade affect your estimate for "+(a?.name||"this block")+"?"}
}

export function Conditions({draft}:{draft:Draft}) {
  const q=numeric(draft.tonnes)
  const valid=Number.isSafeInteger(q) && q>0
  return <>
    <p>Each strategy can make up to <strong>{draft.budget || "—"} {numeric(draft.budget)===1?"operation":"operations"}</strong>. Each takes <strong>{draft.tonnes || "—"} {q===1?"tonne":"tonnes"}</strong> of rock from one block. A block’s reserve is the rock available there. The run ends early if no block has enough rock for another operation.</p>
    <Table label="Starting estimates and reserves" heads={["Block","Survey mean (g/t)","Reserve (t)","Maximum operations"]}
      rows={draft.blocks.map(b=>[b.name||"Unnamed",b.mean||"—",b.reserve||"—",valid && Number.isSafeInteger(numeric(b.reserve)) && numeric(b.reserve)>=0?fmt(Math.floor(numeric(b.reserve)/q)):"—"])}/>
  </>
}

export function Briefing({draft,expanded=false}:{draft:Draft,expanded?:boolean}) {
  const story=contextFor(draft)
  const modified=isCustom(draft) && !!presets[draft.origin]
  const full=<>
    <Conditions draft={draft}/>
    <p>Grade describes how concentrated the valuable mineral is in the rock, in grams per tonne (g/t). A prior describes which block averages seem plausible given the survey. Digging reveals only the grade of the rock extracted in that operation. The block’s true average stays hidden from the strategies.</p>
    <p><strong>Your prediction.</strong> {story.prediction}</p>
  </>
  return <div className="briefing">
    {modified && <p className="note">Adapted from {presets[draft.origin].name}. The figures below reflect your edits.</p>}
    <p className="lead">{story.question}</p>
    <p>{story.situation}</p>
    <p><strong>What to investigate.</strong> {story.watch}</p>
    {expanded?full:<details><summary>Full scenario briefing</summary><div className="annotation">{full}</div></details>}
    {modified && <details><summary>Original scenario description</summary><div className="annotation"><Briefing draft={defaults(draft.origin)} expanded/></div></details>}
  </div>
}
