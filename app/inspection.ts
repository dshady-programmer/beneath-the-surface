// Following changes only the first chart. Keep a distinct comparison block
// even on a step where the strategy picks the comparison target itself.
export function inspectedBlocks(ids:readonly string[],chosen:string|undefined,manual:string|null,comparison:string) {
  const first=manual??chosen??ids[0]
  const second=comparison===first ? ids.find(id=>id!==first) : comparison
  return second?[first,second]:[first]
}
