import unittest
from pipeline.averages import moving_averages, trend_stats


class AveragesTest(unittest.TestCase):
    def test_window_ends_at_last_close(self):
        self.assertEqual(moving_averages([9999, *range(1, 201)]),
                         [195.5, 190.5, 175.5, 100.5])

    def test_base_rate_uses_only_last_199_changes(self):
        stats = trend_stats([1, 10] + [5, 10] * 99 + [10])
        self.assertEqual(stats["upCount"], 99)
        self.assertEqual(stats["trendClose"], 10)
        self.assertEqual(trend_stats([1] * 199), {})

    def test_requires_200_valid_closes(self):
        self.assertIsNone(moving_averages([5] * 199))
        for invalid in (float("nan"), 0, -1, float("inf")):
            self.assertIsNone(moving_averages([invalid] + [5] * 199))
        self.assertEqual(moving_averages([0] + [5] * 200), [5] * 4)
