import assert from "node:assert/strict"
import {evaluate,summarize} from "../src/tracker.js"

const check=(price,scores)=>evaluate([[99,100],price&&[103,price],scores])
const examples=[
  check(101,[.55,null]),check(99,[.73,null]),check(98,[.42,null]),
  check(99,[.15,.8]),check(100,[.3,.66]),check(101,[.4,.51]),
  check(null,[.6,.32]),check(101,null)
]
assert.deepEqual(examples.map(r=>r.result),["Correct","Incorrect","Below 55%","Correct","Incorrect","Below 55%","Missing close","No forecast"])
assert.deepEqual(summarize(examples),{correct:2,total:4,coverage:6,higher:2,binary:4})
assert.equal(check(100,[.2,.8]).actual,"Flat")
const all=(close,p)=>evaluate([[1,100],[103,close],p],true)
assert.equal(all(100,[.49,null]).result,"Correct")
assert.equal(all(99,[.49,null]).prediction,"Flat or lower")
assert.equal(all(101,[.52,.47]).result,"Correct")
assert.equal(all(100,[.25,.22]).prediction,"Flat")
assert.equal(all(99,[.45,.49]).result,"Correct")
assert.equal(all(99,[.45,.49]).prediction,"Slightly bearish")
assert.equal(all(99,[.45,.49]).probability,.49)
assert.equal(all(99,[.51,.44]).result,"Incorrect")
assert.equal(check(99,[.45,.49]).called,false)
assert.equal(all(100,null).result,"No forecast")

assert.equal(all(100,[.25,.22]).probability,.53)
assert.equal(all(100,[.25,.22]).result,"Correct")
