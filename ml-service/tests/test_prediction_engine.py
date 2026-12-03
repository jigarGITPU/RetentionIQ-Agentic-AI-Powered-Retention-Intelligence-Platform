import unittest
import os
import sys
import tempfile
import pandas as pd
import numpy as np

# Add ml-service root to path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from services.prediction_engine import PredictionEngine

class TestPredictionEngine(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.csv_path = os.path.join(self.temp_dir, "test_customer.csv")
        np.random.seed(42)
        df = pd.DataFrame({
            "CustomerID": [f"C{i:03d}" for i in range(50)],
            "Age": np.random.randint(18, 70, size=50),
            "Tenure": np.random.randint(1, 60, size=50),
            "MonthlyCharges": np.random.uniform(20.0, 120.0, size=50),
            "Contract": np.random.choice(["Month-to-month", "One year", "Two year"], size=50),
            "Churn": np.random.choice(["Yes", "No"], size=50)
        })
        df.to_csv(self.csv_path, index=False)

    def test_fit_and_transform_preprocessor(self):
        engine = PredictionEngine()
        df = pd.read_csv(self.csv_path)
        X_scaled, y, feature_names, preprocessor_bundle = engine.fit_preprocessor(df, target_col="Churn")
        
        self.assertEqual(X_scaled.shape[0], 50)
        self.assertGreater(len(feature_names), 0)
        self.assertEqual(preprocessor_bundle["version"], "1.0.0")
        self.assertIn("scaler", preprocessor_bundle)
        
        # Test transform without re-fitting
        new_df = df.iloc[:5].copy()
        X_new, _, new_features = engine.transform_with_preprocessor(new_df, preprocessor_bundle, target_col="Churn")
        self.assertEqual(X_new.shape[0], 5)
        self.assertEqual(X_new.shape[1], X_scaled.shape[1])

    def test_versioned_model_training_and_prediction(self):
        engine = PredictionEngine()
        train_result = engine.train(self.csv_path, retention_type="customer", dataset_id="testds01", version=1)
        
        self.assertTrue(len(train_result["best_model"]) > 0)
        self.assertGreaterEqual(len(train_result["metrics"]), 3)
        self.assertTrue(os.path.exists(train_result["preprocessor_path"]))
        
        # Test prediction using versioned artifacts
        predictions = engine.predict(
            self.csv_path,
            retention_type="customer",
            dataset_id="testds01",
            version=1,
            model_name="XGBoost"
        )
        
        self.assertEqual(len(predictions), 50)
        self.assertIn("prediction", predictions[0])
        self.assertIn("probability", predictions[0])
        self.assertTrue(0.0 <= predictions[0]["probability"] <= 1.0)

if __name__ == '__main__':
    unittest.main()
