import json
import unittest
from pathlib import Path
import numpy as np
import pandas as pd

from pipeline.data import clean, features, market_features
from pipeline.download import WORLD
from pipeline.model import folds, scores


class Research(unittest.TestCase):
    def setUp(self):
        self.days = pd.bdate_range("2019-01-01", periods=1000)
        c = np.arange(1000) / 5 + 100
        self.frame = pd.DataFrame(dict(Close=c, Open=c, Low=c-1, High=c+1, Volume=500), index=self.days)
        self.market = market_features({key:self.frame for key in WORLD})

    def test_invalid_candles(self):
        self.frame.iloc[0, 2] = 500
        self.frame.iloc[1, 4] = -10
        self.assertEqual(len(clean(self.frame)), 998)

    def test_prior_close(self):
        self.assertAlmostEqual(self.market["Nasdaq return"].iloc[26],
                               self.frame.Close.pct_change().iloc[25])

    def test_label_and_causality(self):
        day = self.days[100]
        past = features(self.frame, self.market)
        self.assertAlmostEqual(past.loc[day,"change"], self.frame.Close.iloc[105]/self.frame.Close.iloc[100]-1)
        self.assertTrue(past.change.tail(5).isna().all())
        self.frame.iloc[101:,:] *= 1.02
        changed = features(self.frame, self.market)
        pd.testing.assert_frame_equal(past.loc[:day].drop(columns="change"),
                                      changed.loc[:day].drop(columns="change"))

    def test_missing_session(self):
        x = features(self.frame.drop(self.days[104]), self.market)
        self.assertTrue(pd.isna(x.loc[self.days[100],"change"]))
        self.assertNotIn(self.days[105], x.index)

    def test_embargo(self):
        splits = list(folds(self.days, pd.Timestamp("2021-01-01")))
        self.assertTrue(splits)
        for last, first, _ in splits:
            self.assertEqual(self.days.get_loc(first)-self.days.get_loc(last), 6)

    def test_calibration(self):
        m = scores(np.array([1,0,1,0]), np.array([.65,.65,.8,.1]))
        self.assertEqual(m["accuracy"], .75)
        self.assertEqual(m["calibration"][1], [.65,.5,2])

    def test_published_files(self):
        path = Path("public/data")
        index = json.loads((path/"index.json").read_text(encoding="utf8"))
        self.assertEqual(len(index["world"]),7)
        report = json.loads((path/"report.json").read_text())
        count = hits = 0
        self.assertEqual(index["requested"],len({s["symbol"] for s in index["stocks"]}))
        self.assertEqual(index.get("available",50),sum(bool(s["file"]) for s in index["stocks"]))
        for stock in index["stocks"]:
            if not stock["file"]:
                continue
            data = json.loads((path/stock["file"]).read_text())
            self.assertEqual(data["bars"][-1][0], stock["date"])
            for date, p, vol, drivers, move, end in data["forecasts"]:
                self.assertTrue(0 <= p <= 1 and len(drivers)==3 and vol>=0)
                if move is not None:
                    self.assertLess(date, end)
                    count += 1
                    hits += (p>=.5)==(move>0)
        self.assertEqual(count,report["count"])
        self.assertAlmostEqual(hits/count,report["models"]["Logistic"]["accuracy"],places=4)
