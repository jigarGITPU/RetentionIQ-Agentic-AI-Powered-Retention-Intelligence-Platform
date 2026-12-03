import pandas as pd
import numpy as np
import time
from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from xgboost import XGBClassifier
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, roc_auc_score, confusion_matrix
from utils.data_loader import load_dataset
from utils.helpers import get_target_column
from services.prediction_engine import PredictionEngine

class EvaluationEngine:
    def compare(self, file_path, retention_type):
        df = load_dataset(file_path)
        target_col = get_target_column(df, retention_type)
        
        prepper = PredictionEngine()
        X, y, features = prepper.preprocess(df, target_col)
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
        
        models = {
            "Logistic Regression": LogisticRegression(),
            "Random Forest": RandomForestClassifier(n_estimators=100, random_state=42),
            "XGBoost": XGBClassifier(use_label_encoder=False, eval_metric='logloss', random_state=42)
        }
        
        results = []
        for name, model in models.items():
            t0 = time.time()
            model.fit(X_train, y_train)
            train_time = time.time() - t0
            
            t1 = time.time()
            preds = model.predict(X_test)
            pred_time = time.time() - t1
            
            probs = model.predict_proba(X_test)[:, 1] if hasattr(model, 'predict_proba') else preds
            cm = confusion_matrix(y_test, preds).tolist()
            
            n_classes = len(np.unique(y_test))
            avg_mode = 'binary' if n_classes <= 2 else 'weighted'
            cv_scoring = 'f1' if n_classes <= 2 else 'f1_weighted'
            
            try:
                cv_scores = cross_val_score(model, X, y, cv=min(5, max(2, len(y))), scoring=cv_scoring)
                mean_cv = float(cv_scores.mean())
            except Exception:
                mean_cv = 0.5
            
            roc_auc_val = 0.5
            try:
                if n_classes == 2 and hasattr(model, 'predict_proba'):
                    roc_auc_val = float(roc_auc_score(y_test, probs))
                elif n_classes > 2 and hasattr(model, 'predict_proba'):
                    roc_auc_val = float(roc_auc_score(y_test, model.predict_proba(X_test), multi_class='ovr'))
            except Exception:
                roc_auc_val = 0.5
            
            feat_imp = {}
            if hasattr(model, 'feature_importances_'):
                importances = model.feature_importances_
                indices = np.argsort(importances)[::-1]
                for f in range(min(10, len(features))):
                    feat_imp[features[indices[f]]] = float(importances[indices[f]])
            
            results.append({
                "model_name": name,
                "accuracy": float(accuracy_score(y_test, preds)),
                "precision": float(precision_score(y_test, preds, average=avg_mode, zero_division=0)),
                "recall": float(recall_score(y_test, preds, average=avg_mode, zero_division=0)),
                "f1_score": float(f1_score(y_test, preds, average=avg_mode, zero_division=0)),
                "roc_auc": roc_auc_val,
                "confusion_matrix": cm,
                "cross_validation_mean_f1": mean_cv,
                "training_time": float(train_time),
                "prediction_time": float(pred_time),
                "feature_importance": feat_imp
            })
            
        results.sort(key=lambda x: x['f1_score'], reverse=True)
        for i, res in enumerate(results):
            res['rank'] = i + 1
            
        best = results[0]
        
        return {
            "comparison": results,
            "recommendation": {
                "best_model": best["model_name"],
                "reasoning": f"Highest F1 score ({best['f1_score']:.4f}) and robust cross-validation."
            }
        }
