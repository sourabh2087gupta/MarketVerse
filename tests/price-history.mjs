import assert from "node:assert/strict"
import {comparison,startOfRange,movingAverage,observations,priceRange} from "../src/priceHistory.js"

const bar=(d,c)=>[d,c,c+1,c-1,c,100]
const bars=[bar("2024-01-01",1000),bar("2025-03-21",95),bar("2025-03-24",100),bar("2025-03-27",110),bar("2025-03-28",99)]
assert.equal(startOfRange("2025-03-28","1W"),"2025-03-21")
assert.equal(startOfRange("2024-03-31","1M"),"2024-02-29")
assert.equal(startOfRange("2026-12-24","Max"),"2000-01-01")
const intraday=comparison([
  {symbol:"A",bars:[[300,80,100,70,95],[600,100,110,99,108],[900,108,120,105,120]]},
  {symbol:"B",bars:[[600,50,51,49,50],[900,50,52,42,45]]}
],"1D")
assert.equal(intraday.first,600)
assert.equal(intraday.last,900)
assert.ok(Math.abs(intraday.series[0].points.at(-1).value-20)<1e-6)
assert.ok(Math.abs(intraday.series[1].points.at(-1).value+10)<1e-6)
const long=[bar("2000-01-03",10),bar("2026-01-01",20)]
assert.equal(comparison([{symbol:"One",bars:long},{symbol:"Two",bars:long}],"Max").first,"2000-01-03")
const a={symbol:"A",bars}
const b={symbol:"B",bars:[bar("2025-03-24",50),bar("2025-03-27",40)]}
const window=comparison([a,b],"1W")
assert.equal(window.first,"2025-03-24")
assert.equal(window.last,"2025-03-27")
assert.ok(Math.abs(window.series[1].points.at(-1).value+20)<1e-6)
assert.deepEqual(window.series,comparison([b,a],"1W").series.reverse())
assert.equal(comparison([a,{bars:b.bars.slice(0,1)}],"1W"),null)
assert.equal(comparison([a,{bars:[bar("2024-01-01",99),bar("2024-01-02",100)]}],"1W"),null)
assert.equal(priceRange(bars).high[2],111)
assert.equal(priceRange(bars).low[3],94)
assert.equal(priceRange(bars.slice(-2)).short,true)
assert.equal(priceRange([["2025-01-01",50,50,50,50,10]]).position,50)
assert.deepEqual(movingAverage(bars.slice(-3),2).map(p=>p.value),[105,104.5])
const recent=observations(bars.slice(-3))
assert.equal(recent.pros[0].date,"2025-03-27")
assert.equal(recent.cons[0].date,"2025-03-28")
assert.equal(observations(bars.slice(2,4)).cons.length,0)
assert.equal(observations(bars.slice(-1)).pros.length,0)
console.log("Price history, averages, short histories and shared trading periods passed.")
