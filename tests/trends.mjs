import assert from "node:assert/strict"
import {screen,groupListings,radarReport,membershipChanges} from "../src/trends.js"
import {averages,movingAverage} from "../src/priceHistory.js"
assert.deepEqual(screen([],undefined,undefined),{matches:[],eligible:0,above:[0,0,0,0]})
const date="2026-02-04"
const sample={symbol:"A",name:"Alpha",date,sma:[99,90,80,70],price:100}
const stocks=[sample,{...sample,symbol:"B",exchange:"BSE",sme:true,sma:[80,89,85,60]},
  {...sample,symbol:"C",price:99},{...sample,date:"2025-12-30"},{...sample,sma:null},{...sample,sma:[2,1,0,1]}]
const model={asOf:date,rows:[["A",.4]]}
const {matches,eligible}=screen(stocks,date,model)
assert.equal(eligible,3)
assert.deepEqual(matches.map(x=>x.stock.symbol),["A","B"])
assert.deepEqual(matches.map(x=>x.prob),[.4,undefined])
assert.equal(screen(stocks,date,model,"",true).matches.length,1)
assert.equal(screen(stocks,date,model,"SME").matches[0].stock.symbol,"B")
assert.equal(screen(stocks,date,model,"NSE",false,"alpha").matches.length,1)
assert.equal(screen(stocks,date,{...model,asOf:"2026-01-01"},"NSE").matches[0].prob,undefined)
const dual={...sample,isin:"INE123456789"}
const paired=screen([dual,{...dual,exchange:"BSE",symbol:"BSE:A"}],date,model)
assert.equal(groupListings(paired.matches).length,1)
assert.equal(groupListings(paired.matches)[0].rows.length,2)
assert.deepEqual(paired.above,[2,2,2,2])
assert.equal(groupListings(matches).length,2)
const multi=[
  {stock:{symbol:"X"},prob:null},
  {stock:{symbol:"Y",isin:"Y1"},prob:.41},
  {stock:{symbol:"BSE:Y",isin:"Y1"},prob:.73},
  {stock:{symbol:"Z"},prob:.55}]
assert.deepEqual(groupListings(multi).map(g=>g.current.prob),[.55,.41,null])
assert.deepEqual(groupListings(multi,{},false).map(g=>g.current.prob),[.41,.55,null])
assert.deepEqual(groupListings(multi,{Y1:"BSE:Y"}).map(g=>g.current.prob),[.73,.55,null])
const bars=Array.from({length:215},(_,i)=>[i,0,0,0,i+1])
for(const {days} of averages){
  assert.equal(movingAverage(bars.slice(0,days-1),days).length,0)
  assert.equal(movingAverage(bars,days).at(-1).value,215-(days-1)/2)
}
console.log("Trend filters, matching dates and all four SMA windows verified")

const captured={prior:date,latest:"2026-02-05",rows:{A:[[98,100],[98,90]],"BSE:A":[[97,99],[98,101]]},
  radar:{asOf:date,rows:{A:[.4,true],"BSE:A":[.8,true],C:[.9,false],D:[null,true]}}}
const frozen=radarReport(captured,[{...dual,price:90},{...dual,symbol:"BSE:A"},{symbol:"C"},{symbol:"D"}])
assert.deepEqual(Object.keys(frozen.rows),["A","D"])
assert.deepEqual(frozen.rows.A,[[98,100],[98,90],[.4,null]])
assert.equal(radarReport({...captured,prior:"2026-01-31"},stocks),null)

assert.deepEqual(membershipChanges(frozen,[{symbol:"A",isin:"one"},{symbol:"D"}],[{id:"one"},{id:"B"}]),
  {kept:1,removed:1,added:1})
