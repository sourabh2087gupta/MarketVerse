import gzip
import io
import csv
import zipfile
import json
import tempfile
import unittest
from datetime import datetime,timezone
from pathlib import Path
from unittest.mock import patch,MagicMock

from daily_feed import DailyFeed
from pipeline.cloud import cutoff,save
from pipeline.exchange import nse_daily
from tools.build_feed import build


class DailyUpdateTests(unittest.TestCase):
    def test_nse_fallback_checks_session_and_maps_close_not_last_trade(self):
        sample=("TradDt,Src,Sgmt,TckrSymb,SctySrs,PrvsClsgPric,OpnPric,HghPric,LwPric,"
                "LastPric,ClsPric,TtlTradgVol,TtlNbOfTxsExctd\n"
                "2026-12-29,NSE,CM,TEST,SM,99,100,110,95,103,104,900,12\n")
        payload=io.BytesIO()
        with zipfile.ZipFile(payload,"w") as f:
            f.writestr("sample.csv",sample)
        with patch("pipeline.exchange.request",return_value=payload.getvalue()):
            row=next(csv.DictReader(io.StringIO(nse_daily(datetime(2026,12,29).date()).decode())))
            self.assertEqual([row[k] for k in ("SYMBOL","SERIES","DATE1","CLOSE_PRICE","TTL_TRD_QNTY")],
                             ["TEST","SM","29-Dec-2026","104","900"])
            with self.assertRaises(ValueError):
                nse_daily(datetime(2026,12,28).date())

    def test_official_nse_mirror_when_primary_is_missing(self):
        from pipeline.exchange import fetch_report,report_path
        day=datetime(2026,12,31).date()
        body=b"SYMBOL, SERIES, DATE1\n"+b"ABC, EQ, 31-Dec-2026\n"*1600
        with tempfile.TemporaryDirectory() as tmp, patch("pipeline.exchange.HISTORY",Path(tmp)), \
             patch("pipeline.exchange.request",side_effect=[b"missing",b"unavailable",body]) as get:
            self.assertTrue(fetch_report(("NSE",day)))
            self.assertIn("https://archives.nseindia.com/",get.call_args.args[0])
            self.assertEqual(gzip.decompress(report_path("NSE",day).read_bytes()),body)
            self.assertFalse(report_path("NSE",datetime(2027,1,1).date()).exists())

    def test_session_boundaries(self):
        utc=datetime(2026,12,28,9,59,tzinfo=timezone.utc)
        self.assertEqual(cutoff(utc,"India"),"2026-12-27")
        self.assertEqual(cutoff(utc.replace(hour=10,minute=0),"India"),"2026-12-28")
        self.assertEqual(cutoff(utc.replace(hour=21),"Global"),"2026-12-27")
        self.assertEqual(cutoff(utc.replace(hour=22),"Global"),"2026-12-28")

    def test_package_and_load(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            output=root/"output"
            day="2026-12-28"
            row=[day,100,110,99,102,900]
            old=["2026-12-24",98,101,98,100,850]
            name="SME-TEST.json"
            save(root/(name+".gz"),dict(bars=[old],forecasts=[[old[0],.5,1,[]]]))
            save(output/"history/india-2026-12-28.gz",{name:row})
            save(output/"latest/forecasts.json.gz",{name:[[day,.51,1,[]]]})
            save(output/"latest/index.json.gz",dict(asOf=day))
            (output/"status.json").write_text(json.dumps(dict(india=day,us=old[0])))
            build(root)
            info=json.loads((root/"site/manifest.json").read_bytes())
            payload=(root/"site"/(info["sha256"]+".zip")).read_bytes()
            feed=DailyFeed(root)
            with patch("daily_feed.requests.get") as get:
                response=MagicMock()
                response.json.return_value=info
                response.__enter__.return_value.iter_content.return_value=[payload]
                get.return_value=response
                feed.refresh()
                self.assertFalse(feed.failed)
                self.assertEqual(json.loads(feed.read("index.json"))["asOf"],day)
                self.assertIsNone(feed.read("missing.json"))
                self.assertIsNone(feed.read("forecasts.json"))
                chart=json.loads(feed.read(name))
                self.assertEqual(chart["bars"],[old,row])
                self.assertEqual(chart["forecasts"],[[day,.51,1,[]]])
                self.assertEqual(chart["featureVersion"],2)
                response.json.return_value=dict(info,sha256="0"*64)
                feed.refresh()
                self.assertTrue(feed.failed)
                self.assertEqual(json.loads(feed.read(name)),chart)
            bundle=root/"app"
            bundle.mkdir()
            (bundle/"startup-feed.json").write_text(json.dumps(info))
            (bundle/"startup-feed.zip").write_bytes(payload)
            cold=DailyFeed(bundle/"dist/data")
            with patch("daily_feed.requests.get",side_effect=OSError):
                cold.check(startup=True)
            self.assertTrue(cold.failed)
            self.assertEqual(cold.info,info)
            self.assertEqual(json.loads(cold.read("index.json"))["asOf"],day)
            cold.archive.close()
            feed.archive.close()
            feed.file.close()
