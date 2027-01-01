import json
import unittest
from unittest.mock import Mock, patch

from close_check import closing_report


class ClosingTests(unittest.TestCase):
    def setUp(self):
        self.dates = ["2026-12-29","2026-12-30"]
        self.prior, self.latest = self.dates
        self.feed = Mock()
        self.snapshot = dict(asOf=self.prior, recordedAt=self.prior+"T12:00:00Z",
                             version=5, rows={"ABC":[.6,.3]})
        self.docs = {
            "index.json":{"stocks":[dict(symbol="ABC",file="ABC.json"),dict(symbol="XYZ")]},
            "listings.json":{"stocks":[]},
            "tracker-india.json":dict(latest=self.prior,rows={"ABC":[None,[11,12]]}),
            "saved/windows":{"asOf":self.prior,"closes":{"ABC.json":[10]*199}},
            "saved/india":[self.snapshot],
            "saved/radar/india":[dict(self.snapshot, rows={"ABC":[.51,True]})]
        }
        self.feed.read.side_effect=lambda key:json.dumps(self.docs[key])
        self.bars=[[d,10,20,5,13,150] for d in self.dates]

    def check(self,missing=False):
        with patch("close_check.download",return_value=dict(bars=self.bars)), \
             patch("close_check.get_reports",return_value=missing), \
             patch("close_check.exchange_bars",side_effect=lambda _,day: {"ABC.json":next(b for b in self.bars if b[0]==day.isoformat())}):
            return closing_report(self.feed,self.prior,self.latest)

    def test_grade_only_frozen_forecasts(self):
        result=self.check()
        self.assertEqual(result["rows"]["ABC"],[[11,12],[10,13],[.6,.3]])
        self.assertIsNone(result["rows"]["XYZ"][1])
        self.assertEqual(result["updates"]["ABC.json"],[self.bars[-1]])
        self.assertEqual(result["benchmarks"]["^NSEI"],[self.bars[-1]])
        self.assertEqual(result["averages"]["ABC.json"],[10.3,10.15,10.06,10.015])
        self.assertEqual(result["radar"]["rows"]["ABC"],[.51,True])
        self.snapshot["recordedAt"]=self.latest+"T08:00:00Z"
        self.assertIsNone(self.check()["rows"]["ABC"][2])

    def test_incomplete_or_no_session(self):
        with self.assertRaises(ValueError):
            self.check(True)
        self.bars.pop()
        self.assertIsNone(self.check())

    def test_skipped_session_never_reuses_old_prediction(self):
        self.bars.append(["2026-12-31",11,20,9,16,800])
        self.latest="2026-12-31"
        result=self.check()
        self.assertEqual(result["prior"],"2026-12-30")
        self.assertIsNone(result["rows"]["ABC"][2])
        self.assertFalse(result["radar"])
