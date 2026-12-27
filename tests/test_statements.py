from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
import json

from pipeline import statements as api


def report(ticker="TEST.NS", field="annualNetIncome", **updates):
    item=dict(asOfDate="2025-03-31", periodType="12M", currencyCode="INR", reportedValue={"raw": 123})
    item.update(updates)
    return {"meta": {"symbol": [ticker], "type": [field]}, field: [item]}


class Statements(TestCase):
    def test_filters(self):
        raw={"timeseries": {"result": [
            report(), report(ticker="OTHER.NS",asOfDate="2024-03-31"),
            report(asOfDate="2026-03-31"), report(periodType="TTM",field="annualTotalDebt"),
            report(field="annualOperatingRevenue",currencyCode="USD"),
            report(field="annualOperatingIncome",reportedValue={"raw": float("nan")}),
            report(field="quarterlyNetIncome",periodType="3M"),
        ]}}
        data=api.normalize(raw,"TEST.NS",date(2025,12,31))
        self.assertEqual(data["currency"],"INR")
        self.assertEqual(data["annual"],[{"date":"2025-03-31","profit":123}])
        self.assertEqual(data["annual"],data["quarterly"])

    def test_cache_and_failure(self):
        with TemporaryDirectory() as name, patch.object(api,"CACHE",Path(name)), \
                patch.object(api,"RETRY",{}), patch.object(api,"request") as fetch:
            fetch.return_value=json.dumps({"timeseries":{"result":[report(currencyCode="USD")]}})
            result=api.statements("TEST.NS")
            self.assertEqual(result["currency"],"USD")
            self.assertEqual(result,api.statements("TEST.NS"))
            fetch.assert_called_once()
            result["checked"]="2020-01-01"
            (Path(name)/"TEST.NS.json").write_text(json.dumps(result))
            fetch.side_effect=OSError("unavailable")
            self.assertTrue(api.statements("TEST.NS")["stale"])
            self.assertEqual(api.statements("MISSING.NS"),{"unavailable":True})
