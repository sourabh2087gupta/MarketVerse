import assert from "node:assert/strict"
import {scenario,orderRows,signal,confidence} from "../src/forecast.js"

const data={asOf:"2026-12-24",grid:[-.05,0,.05],details:{ABC:[.4,"",[[.8,.2],[.5,.5],[.2,.8]]]}}
const stock={symbol:"ABC",price:100,date:data.asOf}
const quote={price:102.5,previousClose:100,sessionDate:"2026-12-28",sessionOpen:true,asOf:"2026-12-28T10:00:00+05:30"}
const time=Date.parse(quote.asOf)
assert(Math.abs(scenario(data,stock,quote,time).up-.65)<1e-6)
for(const change of [{stale:true},{price:130},{sessionOpen:false},{previousClose:101},{sessionDate:data.asOf}]){
  assert.equal(scenario(data,stock,{...quote,...change},time),null)
}
assert.equal(scenario(data,stock,quote,time+21*60000),null)
assert.equal(signal(.52,.46),"Slightly bullish")
assert.equal(signal(.47,.52),"Slightly bearish")
assert.equal(signal(.49,.49),"Balanced")
assert.equal(signal(.55,.44),"Up")
assert.equal(signal(.42,.55),"Down")
assert.equal(signal(.49,undefined),"Unavailable")
assert.equal(confidence(.52,.46),.52)
assert.equal(confidence(.41,.54),.54)
assert.equal(confidence(.49,.49),null)
assert.equal(confidence(.45,null),null)
assert.equal(signal(.38,.6),"Down")
assert.equal(signal(.63,.36),"Up")
const rows=[{stock:{cap:"Small cap"},p:.77,down:.21},{stock:{cap:"Large cap"},p:.4,down:.56}]
assert.equal(orderRows(rows,"size")[0].stock.cap,"Large cap")
assert.equal(orderRows(rows,"up")[0].p,.77)
assert.equal(orderRows(rows,"down")[0].down,.56)
console.log("Provisional forecasts, stale-data exclusions and sort orders passed")

assert.equal(signal(.25,.22),"Flat")
assert.equal(confidence(.25,.22),.53)
assert.equal(signal(.33,.38),"Slightly bearish")
