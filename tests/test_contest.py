import unittest
from unittest.mock import patch
import numpy as np
import pandas as pd
from pipeline.next_session import examples, market_context
from pipeline.contest import select_model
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

    def test_extra_samples_purge_the_boundary(self):
        d=np.arange(9)
        panel=Panel(d,d[:,None],np.array([1,0,1,-1,np.nan,0,-1,0,np.nan]),d%6==0,expanded=d%6<2)
        self.assertEqual(d[panel.training("Expanded",7)].tolist(),[0,1,6])
        self.assertEqual(d[panel.training("Diversified",7)].tolist(),[0,6])

    def test_extra_training_requires_reliable_up_calls(self):
        old=dict(threeWay=.54,brier=.24,upCount=500,upPrecision=.61)
        scores=dict(Diversified=old,Expanded=dict(old,threeWay=.55,upPrecision=.60))
        self.assertEqual(select_model(scores,"Diversified"),"Diversified")
        scores["Combined"]=dict(old,threeWay=.545,brier=.239)
        self.assertEqual(select_model(scores,"Diversified"),"Combined")
        scores["Combined"]["upCount"]=5
        self.assertEqual(select_model(scores,"Diversified"),"Diversified")

    def test_market_context_ignores_future_prices(self):
        days=pd.date_range("2026-01-01",periods=65)
        frame=pd.concat([pd.DataFrame(dict(day=days,symbol=s,Volume=100,
            Close=100+np.arange(len(days))*rate)) for s,rate in (("A",1),("B",.5))])
        def features():
            d,_,x,_=examples(frame,days,market_context(frame,days))
            return x[d<64]
        a=features()
        frame.loc[frame.day==days[-1],"Close"]*=1.1
        np.testing.assert_array_equal(a,features())
        self.assertEqual(a.shape[1],76)
        self.assertTrue(np.isfinite(a).all())
