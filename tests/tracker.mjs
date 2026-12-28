import assert from "node:assert/strict"
import {evaluate,summarize} from "../src/tracker.js"

const check=(price,scores)=>evaluate([[99,100],price&&[103,price],scores])
const examples=[
  check(101,[.55,null]),check(99,[.73,null]),check(98,[.42,null]),
  check(99,[.15,.8]),check(100,[.3,.66]),check(101,[.4,.51]),
  check(null,[.6,.32]),check(101,null)
]
assert.deepEqual(examples.map(r=>r.result),["Correct","Incorrect","Uncertain","Correct","Incorrect","Uncertain","Missing close","No forecast"])
assert.deepEqual(summarize(examples),{correct:2,total:4,coverage:6,higher:2,binary:4})
assert.equal(check(100,[.2,.8]).actual,"Flat")
