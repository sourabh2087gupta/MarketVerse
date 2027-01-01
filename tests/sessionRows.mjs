import assert from "node:assert/strict"
import {sessionRows} from "../src/sessionRows.js"

const history=[["2026-12-23",1235,1235.8,1221.7,1235],["2026-12-24",1235,1235.6,1223,1228.8]]
const quote={price:1230.4,open:1228,high:1237.7,low:1220.1,sessionDate:"2026-12-28",sessionOpen:true}
const current=sessionRows(history,quote)
assert.equal(current.kind,"trading")
assert.deepEqual(current.rows[0],["2026-12-28",1228,1237.7,1220.1,1230.4])
assert.deepEqual(current.rows.slice(1),[history[1],history[0]])
assert.equal(sessionRows(history,{...quote,sessionOpen:false}).kind,"provisional")
assert.equal(sessionRows(history,{...quote,stale:true}).kind,"stale")
assert.equal(sessionRows(history,{...quote,open:undefined}).rows[0][1],null)
assert.equal(sessionRows(history,{...quote,sessionDate:"2026-12-22"}).kind,"saved")
assert.equal(sessionRows(history,null).kind,"saved")
const complete=[...history,[quote.sessionDate,1228,1237.7,1220.1,1230.5]]
const saved=sessionRows(complete,quote)
assert.equal(saved.kind,"saved")
assert.deepEqual(saved.rows,[complete[2],complete[1]])
assert.equal(history.length,2)
console.log("Session rollover, missing fields, stale quotes, final close and deduplication passed")
