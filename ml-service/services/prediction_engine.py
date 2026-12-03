import pandas as pd
import numpy as np
import os
import joblib
import time
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from xgboost import XGBClassifier
from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, roc_auc_score
from config import Config
from utils.data_loader import load_dataset
from utils.helpers import get_target_column

class PredictionEngine:
    def fit_preprocessor(self, df, target_col=None):
        """
        Fits encoders, imputers, and scalers on the training dataset.
        Returns the preprocessed X, encoded y, and the preprocessor bundle.
        """
        X = df.copy()
        y = None
        target_encoder = None
        
        if target_col and target_col in X.columns:
            y_raw = X.pop(target_col)
            if y_raw.dtype == 'bool':
                y = y_raw.astype(int).values
            elif not pd.api.types.is_numeric_dtype(y_raw):
                clean_y = y_raw.astype(str).str.strip().str.lower()
                binary_map = {'yes': 1, 'y': 1, 'true': 1, '1': 1, 'churned': 1, 'attrited': 1, 'left': 1,
                              'no': 0, 'n': 0, 'false': 0, '0': 0, 'retained': 0, 'stayed': 0, 'active': 0}
                if set(clean_y.unique()).issubset(binary_map.keys()):
                    y = clean_y.map(binary_map).values
                else:
                    target_encoder = LabelEncoder()
                    y = target_encoder.fit_transform(y_raw.astype(str))
            else:
                y = y_raw.values

        categorical_encoders = {}
        for col in X.columns:
            if not pd.api.types.is_numeric_dtype(X[col]):
                le = LabelEncoder()
                X[col] = le.fit_transform(X[col].astype(str))
                categorical_encoders[col] = le
                
        numeric_cols = list(X.select_dtypes(include=[np.number]).columns)
        numeric_means = {col: float(X[col].mean()) if not np.isnan(X[col].mean()) else 0.0 for col in numeric_cols}
        
        for col in numeric_cols:
            X[col] = X[col].fillna(numeric_means[col])
        X = X.fillna(0)
        
        feature_names = list(X.columns)
        scaler = StandardScaler()
        X_scaled = scaler.fit_transform(X)
        
        preprocessor_bundle = {
            "categorical_encoders": categorical_encoders,
            "numeric_cols": numeric_cols,
            "numeric_means": numeric_means,
            "feature_names": feature_names,
            "scaler": scaler,
            "target_col": target_col,
            "target_encoder": target_encoder,
            "version": "1.0.0"
        }
        
        return X_scaled, y, feature_names, preprocessor_bundle

    def transform_with_preprocessor(self, df, preprocessor_bundle, target_col=None):
        """
        Transforms inference data using an existing, fitted preprocessor bundle.
        Never fits new scalers or encoders.
        """
        X = df.copy()
        y = None
        
        target = target_col or preprocessor_bundle.get("target_col")
        if target and target in X.columns:
            y_raw = X.pop(target)
            target_encoder = preprocessor_bundle.get("target_encoder")
            if target_encoder:
                try:
                    y = target_encoder.transform(y_raw.astype(str))
                except Exception:
                    y = y_raw.values
            else:
                y = y_raw.values
                
        categorical_encoders = preprocessor_bundle.get("categorical_encoders", {})
        for col, le in categorical_encoders.items():
            if col in X.columns:
                # Handle unseen categories gracefully
                classes = set(le.classes_)
                col_values = X[col].astype(str).map(lambda s: s if s in classes else le.classes_[0])
                X[col] = le.transform(col_values)
                
        numeric_means = preprocessor_bundle.get("numeric_means", {})
        for col, mean_val in numeric_means.items():
            if col in X.columns:
                X[col] = pd.to_numeric(X[col], errors='coerce').fillna(mean_val)
                
        feature_names = preprocessor_bundle.get("feature_names", list(X.columns))
        # Align columns
        for col in feature_names:
            if col not in X.columns:
                X[col] = 0
        X = X[feature_names]
        X = X.fillna(0)
        
        scaler = preprocessor_bundle.get("scaler")
        if scaler:
            X_scaled = scaler.transform(X)
        else:
            X_scaled = X.values
            
        return X_scaled, y, feature_names

    def preprocess(self, df, target_col=None, is_training=True):
        """
        Backward-compatible wrapper for existing controllers.
        """
        if is_training:
            X_scaled, y, features, _ = self.fit_preprocessor(df, target_col)
            return X_scaled, y, features
        else:
            # Quick fallback if no preprocessor bundle was passed
            X = df.copy()
            y = None
            if target_col and target_col in X.columns:
                y = X.pop(target_col)
                if not pd.api.types.is_numeric_dtype(y):
                    y = LabelEncoder().fit_transform(y.astype(str))
                    
            for col in X.columns:
                if not pd.api.types.is_numeric_dtype(X[col]):
                    X[col] = LabelEncoder().fit_transform(X[col].astype(str))
                    
            numeric_cols = X.select_dtypes(include=[np.number]).columns
            X[numeric_cols] = X[numeric_cols].fillna(X[numeric_cols].mean())
            X = X.fillna(0)
            scaler = StandardScaler()
            X_scaled = scaler.fit_transform(X)
            return X_scaled, y, list(X.columns)

    def train(self, file_path, retention_type='customer', dataset_id=None, version=1):
        df = load_dataset(file_path)
        target_col = get_target_column(df, retention_type)
        if not target_col:
            raise ValueError("Target column not found")
            
        X, y, features, preprocessor_bundle = self.fit_preprocessor(df, target_col)
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
        
        models = {
            "Logistic Regression": LogisticRegression(max_iter=1000),
            "Random Forest": RandomForestClassifier(n_estimators=100, random_state=42),
            "XGBoost": XGBClassifier(use_label_encoder=False, eval_metric='logloss', random_state=42)
        }
        
        results = []
        best_f1 = 0
        best_model_name = ""
        
        os.makedirs(Config.ML_MODELS_DIR, exist_ok=True)
        
        # Save versioned preprocessor bundle
        preprocessor_filename = f"preprocessor_{dataset_id or 'default'}_v{version}.joblib"
        preprocessor_path = os.path.join(Config.ML_MODELS_DIR, preprocessor_filename)
        joblib.dump(preprocessor_bundle, preprocessor_path)
        
        # Also save default preprocessor for legacy requests
        default_preprocessor_path = os.path.join(Config.ML_MODELS_DIR, "preprocessor.joblib")
        joblib.dump(preprocessor_bundle, default_preprocessor_path)
        
        for name, model in models.items():
            start = time.time()
            model.fit(X_train, y_train)
            train_time = time.time() - start
            
            preds = model.predict(X_test)
            probs = model.predict_proba(X_test)[:, 1] if hasattr(model, 'predict_proba') else preds
            
            n_classes = len(np.unique(y_test))
            avg_mode = 'binary' if n_classes <= 2 else 'weighted'
            
            f1 = float(f1_score(y_test, preds, average=avg_mode, zero_division=0))
            acc = float(accuracy_score(y_test, preds))
            prec = float(precision_score(y_test, preds, average=avg_mode, zero_division=0))
            rec = float(recall_score(y_test, preds, average=avg_mode, zero_division=0))
            
            roc_auc_val = 0.5
            try:
                if n_classes == 2 and hasattr(model, 'predict_proba'):
                    roc_auc_val = float(roc_auc_score(y_test, probs))
                elif n_classes > 2 and hasattr(model, 'predict_proba'):
                    roc_auc_val = float(roc_auc_score(y_test, model.predict_proba(X_test), multi_class='ovr'))
            except Exception:
                roc_auc_val = 0.5
            
            if f1 > best_f1:
                best_f1 = f1
                best_model_name = name
                
            model_slug = name.replace(' ', '_').lower()
            # Versioned model path
            versioned_model_path = os.path.join(
                Config.ML_MODELS_DIR,
                f"model_{dataset_id or 'default'}_v{version}_{model_slug}.joblib"
            )
            joblib.dump(model, versioned_model_path)
            
            # Default model path (backward-compatible)
            legacy_model_path = os.path.join(Config.ML_MODELS_DIR, f"{model_slug}.joblib")
            joblib.dump(model, legacy_model_path)
            
            results.append({
                "model": name,
                "accuracy": acc,
                "precision": prec,
                "recall": rec,
                "f1": f1,
                "roc_auc": roc_auc_val,
                "training_time": float(train_time),
                "model_path": versioned_model_path,
                "legacy_model_path": legacy_model_path,
                "preprocessor_path": preprocessor_path,
                "model_version": f"{version}",
                "preprocessing_version": preprocessor_bundle["version"]
            })
            
        return {
            "metrics": results,
            "best_model": best_model_name,
            "target_column": target_col,
            "preprocessor_path": preprocessor_path,
            "dataset_id": dataset_id,
            "version": version
        }

    def predict(self, file_path, model_path=None, retention_type='customer', dataset_id=None, version=1, model_name='XGBoost'):
        model_slug = (model_name or 'xgboost').replace(' ', '_').lower()
        
        # Check for versioned or legacy model path
        if not model_path or not os.path.exists(model_path):
            candidates = [
                os.path.join(Config.ML_MODELS_DIR, f"model_{dataset_id}_v{version}_{model_slug}.joblib") if dataset_id else None,
                os.path.join(Config.ML_MODELS_DIR, f"{model_slug}.joblib"),
                os.path.join(Config.ML_MODELS_DIR, "xgboost.joblib")
            ]
            for candidate in candidates:
                if candidate and os.path.exists(candidate):
                    model_path = candidate
                    break
                    
        # If no model exists yet, train first
        if not model_path or not os.path.exists(model_path):
            train_res = self.train(file_path, retention_type, dataset_id=dataset_id, version=version)
            model_path = os.path.join(Config.ML_MODELS_DIR, f"{model_slug}.joblib")
            if not os.path.exists(model_path):
                model_path = os.path.join(Config.ML_MODELS_DIR, "xgboost.joblib")

        df = load_dataset(file_path)
        target_col = get_target_column(df, retention_type)
        
        # Look for saved preprocessor bundle
        preprocessor_path = os.path.join(Config.ML_MODELS_DIR, f"preprocessor_{dataset_id}_v{version}.joblib") if dataset_id else None
        if not preprocessor_path or not os.path.exists(preprocessor_path):
            preprocessor_path = os.path.join(Config.ML_MODELS_DIR, "preprocessor.joblib")
            
        if preprocessor_path and os.path.exists(preprocessor_path):
            preprocessor_bundle = joblib.load(preprocessor_path)
            X, _, _ = self.transform_with_preprocessor(df, preprocessor_bundle, target_col=target_col)
        else:
            X, _, _ = self.preprocess(df, target_col=target_col, is_training=False)
        
        model = joblib.load(model_path)
        preds = model.predict(X)
        probs = model.predict_proba(X)[:, 1] if hasattr(model, 'predict_proba') else preds
        
        predictions = []
        for i, (pred, prob) in enumerate(zip(preds, probs)):
            predictions.append({
                "row_index": i,
                "prediction": int(pred),
                "probability": float(prob),
                "confidence": float(max(prob, 1-prob))
            })
            
        return predictions
