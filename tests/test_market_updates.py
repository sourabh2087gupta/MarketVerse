import json
from datetime import datetime
from pathlib import Path
import unittest
from unittest.mock import patch
import serve
import numpy as np
import pandas as pd
from pipeline.next_session import examples
from pipeline.refresh import schedule_cutoff,IST
from pipeline.extended import wide_features
from pipeline.data import features


class MarketUpdates(unittest.TestCase):
    def setUp(self):
        self.days=pd.bdate_range("2025-01-01",periods=100)
        c=np.arange(100)*.12+70
        self.frame=pd.DataFrame(dict(day=self.days,symbol="TEST",Open=c-.2,Close=c,
                                     High=c+1,Low=c-1,Volume=1234))

    def test_quote_day_range(self):
        meta = dict(symbol="DEMO.NS", currency="INR", regularMarketPrice=100, regularMarketTime=1723629600,
                    regularMarketDayHigh=103, regularMarketDayLow=96, chartPreviousClose=99)
        def quote():
            raw = json.dumps({"chart": {"result": [{"meta": meta}]}})
            with patch.dict(serve.tickers, {"DEMO": "DEMO.NS"}), patch.dict(serve.cache, {}, clear=True), \
                    patch("pipeline.exchange.request", return_value=raw):
                return serve.snapshot("DEMO")
        result = quote()
        self.assertEqual((result["low"], result["high"]), (96, 103))
        self.assertEqual(result["previousClose"],99)
        meta["chartPreviousClose"]=0
        self.assertNotIn("previousClose",quote())
        meta["regularMarketDayHigh"] = 98
        self.assertNotIn("high", quote())
        del meta["regularMarketDayLow"]
        self.assertEqual(quote()["price"], 100)

    def test_browser_data(self):
        for name in ("report.json","exchange-report.json"):
            with self.assertRaises(FileNotFoundError):
                serve.browser_data(Path(name))
        sample=dict(bars=[["2025-01-02",1,2,1,2]],archive={"old":1},
                    forecasts=[["2025-01-01",.2,1,[],1],["2025-01-02",.3,1,[],None]],
                    topRate=.4,accuracy=.6,brier=.2,baseline=.25)
        with patch.object(Path,"read_bytes",return_value=json.dumps(sample).encode()):
            self.assertEqual(json.loads(serve.browser_data(Path("stock.json"))),
                             dict(bars=sample["bars"],forecasts=[["2025-01-02",.3,1,[]]]))

    def test_session_cutoff(self):
        d=datetime(2026,12,24,15,59,tzinfo=IST)
        self.assertEqual(schedule_cutoff(d,"india").day,23)
        self.assertEqual(schedule_cutoff(d.replace(hour=16),"india").day,24)
        self.assertEqual(schedule_cutoff(d.replace(hour=3,minute=15),"us").day,22)
        self.assertEqual(schedule_cutoff(d.replace(hour=4),"us").day,23)

    def test_no_lookahead(self):
        i,_,x,y=examples(self.frame,self.days)
        self.frame.loc[81,"Close"]-=.5
        k,_,x2,y2=examples(self.frame,self.days)
        np.testing.assert_allclose(x[i<=80],x2[k<=80])
        self.assertNotEqual(y[i==80][0],y2[k==80][0])
        self.assertTrue(np.isnan(y[-1]))

    def test_recent_history_and_pressure(self):
        frame=self.frame.iloc[:21].copy()
        frame.loc[20,["Open","High","Low","Close"]]=frame.loc[19,"Close"]*.95
        i,_,x,y=examples(frame,self.days)
        self.assertEqual(i.tolist(),[20])
        self.assertTrue(np.isfinite(x).all())
        self.assertEqual(x[0,33],1)
        self.assertEqual(x[0,34],-1)
        self.assertTrue(np.isnan(y[0]))
        frame.loc[4,"Volume"]=0
        self.assertEqual(len(examples(frame,self.days)[0]),0)

    def test_batched_features(self):
        market=pd.DataFrame({"market":.03},index=self.days)
        single=features(self.frame.set_index("day"),market)
        wide=wide_features(self.frame,market).set_index("day")
        np.testing.assert_allclose(wide[single.columns],single,atol=1e-6,equal_nan=True)

    def test_exchange_coverage(self):
        root=Path("public/data")
        listings=json.loads((root/"listings.json").read_bytes())
        self.assertEqual(listings["requested"],len(set(r["symbol"] for r in listings["stocks"])))
        self.assertEqual(listings["available"],sum(bool(s["file"]) for s in listings["stocks"]))
        for ex in ("NSE","BSE"):
            self.assertTrue(any(s["sme"] and s["exchange"]==ex and s["file"] for s in listings["stocks"]))

    def test_ranking_order(self):
        for key in ("india","us"):
            rank=json.loads(Path("public/data/next-"+key+".json").read_bytes())
            p=[r[1] for r in rank["rows"]]
            self.assertEqual(p,sorted(p,reverse=True))
            self.assertTrue(all(0<=v<=1 for v in p))
            self.assertGreater(rank["asOf"],rank["end"])
            self.assertEqual(rank["topCount"],900)
