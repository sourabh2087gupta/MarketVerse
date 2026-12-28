import tempfile
import unittest
from datetime import datetime
from pathlib import Path

from pipeline.cloud_tracker import freeze, freeze_radar, eligible, pair, report


class TrackerTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.dates = ["2026-12-24", "2026-12-28"]
        self.scores = dict(asOf=self.dates[0], rows=[["AAA", .15]], details={"AAA": [.8, "", []]}, modelVersion=3)

    def test_immutable_next_session_only(self):
        freeze(self.folder, "india", self.scores, datetime.fromisoformat("2026-12-24T18:00:00+05:30"))
        freeze(self.folder, "india", dict(self.scores, rows=[["AAA", .9]]))
        self.assertEqual(eligible(self.folder, "india", *self.dates)["rows"]["AAA"], [.15, .8])
        self.assertFalse(eligible(self.folder, "india", "2026-12-28", "2026-12-29"))
        self.assertFalse(eligible(self.folder, "us", *self.dates))

    def test_upgrade_keeps_first_snapshot_and_rejects_post_open_revisions(self):
        for version,stamp in [(3,"2026-12-24T19:00:00Z"),(4,"2026-12-27T12:00:00Z"),(5,"2026-12-28T04:00:00Z")]:
            freeze(self.folder,"india",dict(self.scores,modelVersion=version),datetime.fromisoformat(stamp))
        self.assertEqual(eligible(self.folder,"india",*self.dates)["version"],4)
        self.assertEqual(len(list(self.folder.iterdir())),3)

    def test_reject_open_or_later(self):
        for region, stamp in (("india", "2026-12-28T03:45:00Z"), ("us", "2026-12-28T14:31:00Z")):
            freeze(self.folder, region, self.scores, datetime.fromisoformat(stamp))
            self.assertFalse(eligible(self.folder, region, *self.dates))

    def test_radar_keeps_original_membership_and_probabilities(self):
        prior,latest=self.dates
        directory=[dict(symbol=k,date=prior,price=p,sma=[8,7,6,5]) for k,p in [("AAA",10),("BBB",8),("CCC",9)]]
        freeze_radar(self.folder,"india",self.scores,directory,datetime.fromisoformat("2026-12-27T12:00:00Z"))
        directory[0].update(price=4,date=latest)
        freeze_radar(self.folder,"india",self.scores,directory)
        doc=report(self.folder,"india",self.dates,{},directory,{})
        self.assertEqual(doc["radar"]["rows"],{"AAA":[.15,True],"CCC":[None,True]})
        self.assertIsNone(doc["rows"]["AAA"][2])

    def test_missing_session_and_no_forecast(self):
        bars = [["2026-12-23", 1, 2, 1, 2], ["2026-12-28", 3, 4, 2, 4]]
        data = report(self.folder, "india", self.dates, {"^NSEI": bars}, [{"symbol": "AAA"}],
                      {"AAA": pair(bars, self.dates)})
        self.assertEqual(data["rows"]["AAA"], [None, [3, 4], None])
        self.assertEqual(data["indices"]["^NSEI"], [None, [3, 4]])
