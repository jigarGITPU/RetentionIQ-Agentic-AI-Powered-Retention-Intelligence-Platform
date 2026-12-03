import unittest
import os
import shutil
import tempfile
import numpy as np
import pandas as pd
import joblib
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

import sys
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from config import Config
from services.explainability_engine import (
    explain_entity,
    explain_counterfactual,
    _verify_additivity,
    _is_actionable,
)
from services.prediction_engine import PredictionEngine


class TestExplainabilityEngine(unittest.TestCase):
    def setUp(self):
        self.test_dir = tempfile.mkdtemp()
        self.orig_models_dir = Config.ML_MODELS_DIR
        Config.ML_MODELS_DIR = self.test_dir

        # Create a synthetic dataset
        np.random.seed(42)
        n_samples = 100
        self.df = pd.DataFrame({
            'MonthlyCharges': np.random.uniform(20, 120, n_samples),
            'tenure': np.random.randint(1, 72, n_samples),
            'Contract': np.random.choice(['Month-to-month', 'One year', 'Two year'], n_samples),
            'TechSupport': np.random.choice(['Yes', 'No'], n_samples),
            'age': np.random.randint(18, 70, n_samples),  # Non-actionable
            'Churn': np.random.choice([0, 1], n_samples)
        })

        # Save synthetic dataset to temp csv
        self.csv_path = os.path.join(self.test_dir, 'synthetic_data.csv')
        self.df.to_csv(self.csv_path, index=False)

        # Train a model to create preprocessor & model artifacts
        self.engine = PredictionEngine()
        self.train_res = self.engine.train(
            self.csv_path,
            retention_type='customer',
            dataset_id='test_ds_1',
            version=1
        )

    def tearDown(self):
        Config.ML_MODELS_DIR = self.orig_models_dir
        shutil.rmtree(self.test_dir)

    def test_shap_explanation_and_additivity(self):
        entity = {
            'MonthlyCharges': 85.0,
            'tenure': 6,
            'Contract': 'Month-to-month',
            'TechSupport': 'No',
            'age': 35
        }

        res = explain_entity(
            dataset_id='test_ds_1',
            row_index=0,
            entity_data=entity,
            model_name='Random Forest',
            version=1,
            domain='customer'
        )

        self.assertIn('shap_values', res)
        self.assertIn('feature_importances', res)
        self.assertIn('additivity_check', res)
        self.assertTrue(res['additivity_check']['passes'], f"Additivity check failed: {res['additivity_check']}")
        self.assertGreater(len(res['feature_importances']), 0)

    def test_actionable_filtering(self):
        # 'age' should NOT be actionable
        self.assertFalse(_is_actionable('age', 'customer'))
        self.assertFalse(_is_actionable('employee_id', 'employee'))

        # 'MonthlyCharges' and 'Contract' should be actionable
        self.assertTrue(_is_actionable('MonthlyCharges', 'customer'))
        self.assertTrue(_is_actionable('Contract', 'customer'))
        self.assertTrue(_is_actionable('OverTime', 'employee'))

    def test_counterfactual_excludes_non_actionable(self):
        entity = {
            'MonthlyCharges': 95.0,
            'tenure': 2,
            'Contract': 'Month-to-month',
            'TechSupport': 'No',
            'age': 55
        }

        cf_res = explain_counterfactual(
            dataset_id='test_ds_1',
            row_index=0,
            entity_data=entity,
            model_name='Random Forest',
            version=1,
            domain='customer',
            target_probability=0.3
        )

        self.assertIn('counterfactual_recommendations', cf_res)
        recs = cf_res['counterfactual_recommendations']

        # Ensure non-actionable feature 'age' is NEVER in counterfactual recommendations
        rec_features = [r['feature'] for r in recs]
        self.assertNotIn('age', rec_features)


if __name__ == '__main__':
    unittest.main()
