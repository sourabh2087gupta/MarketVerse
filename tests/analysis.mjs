import assert from "node:assert/strict"
import {companyNotes,priceNotes,yearlyPair} from "../src/analysis.js"

const series=[
  {date:"2023-03-31",profit:10,sales:100,debt:10},
  {date:"2024-03-31",profit:20,sales:100,debt:10},
  {date:"2025-03-31",profit:30,sales:200,debt:20}
]
const review=companyNotes(series)
assert.ok(review.pros.some(s=>s.includes("2 years in a row")))
assert.ok(review.cons.some(s=>s.includes("debt")))
assert.ok(review.cons.some(s=>s.includes("20% to 15%")))
assert.ok(!companyNotes(series,true).cons.some(s=>s.includes("debt")))
assert.equal(companyNotes([series[0],series[2]]),null)
assert.equal(companyNotes([]),null)
assert.equal(companyNotes([{date:"2024-03-31",profit:1},{date:"2025-06-30",profit:2}]),null)
assert.equal(yearlyPair([...series,{date:"2026-03-31",cash:30}])[1].date,"2025-03-31")
function profit(a,b){
  return companyNotes([{date:"2024-03-31",profit:a},{date:"2025-03-31",profit:b}],false,"USD")
}
assert.match(profit(-1e6,3e6).pros[0],/profit of US\$3 million after a loss/)
assert.match(profit(-100,-80).pros[0],/narrowed/)
assert.match(profit(-80,-100).cons[0],/widened/)
assert.match(profit(0,-50).cons[0],/breaking even/)
assert.match(profit(1,0).cons[0],/100%/)
assert.equal(profit(0,0),null)
const bars=[["2026-05-01",0,0,0,10],["2026-05-02",0,0,0,8]]
assert.equal(priceNotes(bars).cons[0],"The share lost 20% on 2 May 2026.")
assert.equal(priceNotes(bars.slice(0,1)).cons.length,0)
console.log("Company comparisons, losses, missing periods, currencies and price notes passed.")
