import unittest
from unittest.mock import patch
import numpy as np
from pipeline.contest import Panel, choose, interpolate, metrics, CANDIDATES
from pipeline.cloud_models import public_scores


class ModelTests(unittest.TestCase):
    def test_split_purges_boundary_and_unfinished_rows(self):
        days=np.arange(9)
        panel=Panel(days,days[:,None],np.array([1,0,1,-1,1,0,-1,0,np.nan]),days%2==0)
        train,test=panel.split(5,9)
        self.assertEqual(days[train].tolist(),[0,2])
        self.assertEqual(days[test].tolist(),[5,6,7])
        self.assertLess(days[train].max()+1,days[test].min())

    def test_candidate_selection_never_uses_reserved_dates(self):
        periods=[]
        def compare(panel,start,stop):
            periods.append((start,stop))
            y=np.array([1,1,-1])
            prob={name:np.tile([.4,0,.6],(3,1)) for name in CANDIDATES}
            # Higher threshold accuracy but worse Brier error.
            prob["Candle"]=np.array([[.49,0,.51],[.49,0,.51],[.501,0,.499]])
            return y,prob
        with patch("pipeline.contest.compare",side_effect=compare):
            model,_=choose(Panel(None,None,None,None),300,"Linear")
        self.assertEqual(periods,[(219,259),(259,299)])
        self.assertNotEqual(model,"Candle")

    def test_provisional_interpolation(self):
        def predict(x):
            up=np.where(x[:,-1]>0,.7,.3)
            return np.column_stack([1-up,up*0,up])
        values=interpolate(predict,np.array([[0,.005],[0,.01],[0,-.2]]))
        np.testing.assert_allclose(values[:,2],[.5,.7,.3])
        np.testing.assert_allclose(values.sum(axis=1),1)

    def test_metrics_distinguish_non_up_from_declines(self):
        report=metrics(np.array([0,-1,1]),np.array([[.6,.2,.2],[.51,.01,.48],[.2,.1,.7]]))
        self.assertEqual(report["accuracy"],1)
        self.assertAlmostEqual(report["coverage"],2/3)
        self.assertAlmostEqual(report["called"],.5)
        with self.assertRaises(ValueError):
            metrics(np.array([1]),np.array([[.6,.6,.2]]))

    def test_public_output_excludes_internal_scores(self):
        public=public_scores(dict(asOf="2026-12-24",models={"close":"Candle"},details={},rows=[],
                                  grid=[],modelVersion=3,accuracy=.6,brier=.24))
        self.assertNotIn("accuracy",public)
        self.assertNotIn("brier",public)
        self.assertEqual(public["models"]["close"],"Candle")
