from datetime import date, timedelta
import unittest
from unittest.mock import patch

import numpy as np

from pipeline.history import ticker, START
from pipeline.radar import Samples, features, older_prices, restore_archived


class HistoryTests(unittest.TestCase):
    def test_market_identifiers(self):
        self.assertEqual(ticker({"symbol":"ABC"}), "ABC.NS")
        self.assertEqual(ticker({"symbol":"ABC","sme":True}), "ABC-SM.NS")
        self.assertEqual(ticker({"symbol":"BSE:ABC","ticker":"ABC","exchange":"BSE"}), "ABC.BO")
        self.assertEqual(ticker({"symbol":"ABC","exchange":"US"}), "ABC")

    def test_overlap_and_quality(self):
        # One pre-2000 row, one valid price, one corrupt candle and three shared dates.
        quote={name:[7.0]*6 for name in ["open","high","low","close","volume"]}
        quote["high"][2]=3
        source={"timestamp":[START+i*86400 for i in range(-1,5)],"meta":{"gmtoffset":0},
                "indicators":{"quote":[quote],"adjclose":[{"adjclose":[3.5]*6}]}}
        bars=[["2000-01-0"+str(i),14,14,14,14,100] for i in range(3,6)]
        prefix,status=older_prices(source,bars,True)
        self.assertEqual(status,"extended")
        self.assertEqual(prefix,[["2000-01-01",14,14,14,14,7]])
        self.assertEqual(older_prices(source,prefix+bars,True),([],"covered"))
        self.assertEqual(older_prices(source,bars[1:],False),([],"no overlap"))
        bars[0][4]=70
        self.assertEqual(older_prices(source,bars,False),([],"inconsistent overlap"))

    def test_archived_history_is_not_a_current_quote(self):
        stock = {"symbol":"BSE:DEMO","ticker":"DEMO","exchange":"BSE","code":"100001","name":"Demo Industries Ltd."}
        prices={name:[5.,6.] for name in ("open","high","low","close")}
        source={"timestamp":[START,START+86400],
                "meta":{"symbol":"DEMO.BO","shortName":stock["name"],"exchangeTimezoneName":"Asia/Kolkata","gmtoffset":19800},
                "indicators":{"quote":[dict(prices,volume=[25,0])]}}
        with patch("pipeline.radar.item",return_value=source), patch("pipeline.radar.path_for"), patch("pipeline.radar.write"):
            self.assertIsNone(restore_archived(dict(stock,name="Different business"),"2026-01-01"))
            data=restore_archived(stock,"2026-01-01")
            self.assertTrue(stock["archiveOnly"])
            self.assertEqual(stock["date"],"2000-01-01")
            self.assertEqual(len(data["bars"]),1)

    def test_causality_and_windows(self):
        days=np.arange(300)
        c=100+np.sin(days/8)
        x=features(c,days)
        self.assertEqual(x.shape,(101,10))
        for column,n in enumerate([10,20,50,200],4):
            self.assertAlmostEqual(x[0,column],np.log(c[199]/c[200-n:200].mean()),places=6)
        c[250:]*=1.5
        np.testing.assert_array_equal(features(c,days)[:51],x[:51])

    def test_sessions_and_holdout(self):
        first=date(2001,1,1)
        bars=[[(first+timedelta(days=i)).isoformat(),1,2,1,1+i%2,100] for i in range(400)]
        samples=Samples(bars[-1][0],1)
        for i in range(3):
            samples.add(str(i),bars,i)
        samples.add("missing",bars[:330]+bars[331:],3)
        with patch("pipeline.radar.fit",side_effect=lambda x,y,p:np.full(len(p),.5)) as fit:
            result=samples.train()
        self.assertEqual(result["testFrom"],bars[-91][0])
        self.assertEqual(result["testCount"],4*90-2)
        self.assertEqual(result["trainCount"],4*200-2)
        self.assertEqual(len(fit.call_args_list[0].args[0]),4*109)
        self.assertEqual(len(result["rows"]),4)
        self.assertEqual(result["brier"],.25)
        with self.assertRaises(ValueError):
            samples.add("duplicate",bars+bars[-1:],0)
