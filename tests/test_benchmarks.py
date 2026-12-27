from unittest import TestCase
from pipeline.benchmarks import MARKETS, parse_chart


class BenchmarkTests(TestCase):
    def setUp(self):
        self.item = {
            "meta":{"symbol":"^NSEI","gmtoffset":19800,"exchangeTimezoneName":"Asia/Kolkata"},
            "timestamp":[1704133200,1704133500,1704133800,1704134100],
            "indicators":{"quote":[{"open":[101,102,102,99],"high":[106,106,106,102],
                                    "low":[98,99,99,98],"close":[103,None,104,100]}]},
        }

    def test_india_group(self):
        self.assertEqual(MARKETS["^NSEI"][1],"India")
        self.assertEqual(MARKETS["^GSPC"][1],"Global")
        self.assertEqual(sum(x[1]=="India" for x in MARKETS.values()),8)

    def test_exchange_midnight_and_gaps(self):
        result=parse_chart(self.item,"^NSEI",True)
        self.assertEqual(result["zone"],"Asia/Kolkata")
        self.assertEqual(result["date"],"2024-01-02")
        self.assertEqual([r[4] for r in result["bars"]],[104,100])
        self.assertIsNone(result["bars"][0][5])
        daily=parse_chart(self.item,"^NSEI",False)
        self.assertEqual([r[0] for r in daily["bars"]],["2024-01-01","2024-01-02"])

    def test_mismatch(self):
        with self.assertRaises(ValueError):
            parse_chart(self.item,"^BSESN",True)
