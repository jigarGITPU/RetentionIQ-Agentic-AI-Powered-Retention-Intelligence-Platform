import pandas as pd
import numpy as np
import os
from datetime import datetime
from sklearn.preprocessing import StandardScaler, MinMaxScaler, LabelEncoder
from utils.data_loader import load_dataset
from utils.helpers import get_target_column

class FeatureEngineer:
    def process(self, file_path, retention_type, options):
        df = load_dataset(file_path)
        target_col = get_target_column(df, retention_type)
        
        # Map frontend option keys to internal keys
        imputation = options.get('missingValue') or options.get('imputation_strategy', 'mean')
        encoding = options.get('encoding') or options.get('encoding_method', 'label')
        scaling = options.get('scaling') or options.get('scaling_method', 'standard')
        feature_selection = options.get('featureSelection') or options.get('feature_selection', False)
        
        imputations = []
        encodings = []
        scalings = []
        dropped_features = []
        report_log = []
        
        original_cols = list(df.columns)
        original_col_count = len(original_cols)
        
        # 1. Missing Value Imputation
        for col in df.columns:
            try:
                missing_count = int(df[col].isna().sum())
                if missing_count > 0:
                    if pd.api.types.is_numeric_dtype(df[col]):
                        if imputation == 'mean':
                            fill_val = df[col].mean()
                        elif imputation == 'median':
                            fill_val = df[col].median()
                        elif imputation == 'drop':
                            df = df.dropna(subset=[col])
                            imputations.append({
                                "column": str(col),
                                "strategy": "drop",
                                "affectedRows": missing_count
                            })
                            report_log.append(f"Dropped {missing_count} rows with missing values in {col}")
                            continue
                        else:
                            mode_result = df[col].mode()
                            fill_val = mode_result.iloc[0] if not mode_result.empty else df[col].mean()
                        df[col] = df[col].fillna(fill_val)
                        imputations.append({
                            "column": str(col),
                            "strategy": imputation,
                            "affectedRows": missing_count
                        })
                        report_log.append(f"Imputed {missing_count} missing values in '{col}' using {imputation}")
                    else:
                        mode_result = df[col].astype(str).mode()
                        fill_val = mode_result.iloc[0] if not mode_result.empty else 'Unknown'
                        df[col] = df[col].fillna(fill_val)
                        imputations.append({
                            "column": str(col),
                            "strategy": "mode",
                            "affectedRows": missing_count
                        })
                        report_log.append(f"Imputed {missing_count} missing values in '{col}' using mode")
            except Exception as e:
                print(f"[FeatureEng] Imputation error on {col}: {e}")
                continue
                
        # 2. Categorical Encoding
        try:
            cat_cols = list(df.select_dtypes(include=['object', 'category']).columns)
            # Also check for string[pyarrow] dtypes
            for c in df.columns:
                if c not in cat_cols and hasattr(df[c].dtype, 'name') and 'string' in str(df[c].dtype).lower():
                    cat_cols.append(c)
            
            if target_col and target_col in cat_cols:
                cat_cols.remove(target_col)
        except Exception:
            cat_cols = []
            
        for col in cat_cols:
            try:
                unique_count = int(df[col].nunique())
                if encoding == 'onehot' and unique_count < 15:
                    dummies = pd.get_dummies(df[col].astype(str), prefix=col, drop_first=True)
                    new_col_names = list(dummies.columns)
                    df = pd.concat([df, dummies], axis=1)
                    df = df.drop(columns=[col])
                    encodings.append({
                        "column": str(col),
                        "method": "One-Hot Encoding",
                        "newColumns": [str(c) for c in new_col_names],
                        "uniqueCategories": unique_count
                    })
                    report_log.append(f"One-hot encoded '{col}' ({unique_count} categories → {len(new_col_names)} columns)")
                else:
                    le = LabelEncoder()
                    df[col] = le.fit_transform(df[col].astype(str))
                    encodings.append({
                        "column": str(col),
                        "method": "Label Encoding",
                        "newColumns": [],
                        "uniqueCategories": unique_count
                    })
                    report_log.append(f"Label encoded '{col}' ({unique_count} categories)")
            except Exception as e:
                print(f"[FeatureEng] Encoding error on {col}: {e}")
                continue
                    
        # Encode target column if still string
        if target_col and target_col in df.columns:
            try:
                if not pd.api.types.is_numeric_dtype(df[target_col]):
                    le = LabelEncoder()
                    df[target_col] = le.fit_transform(df[target_col].astype(str))
                    encodings.append({
                        "column": str(target_col),
                        "method": "Label Encoding (Target)",
                        "newColumns": [],
                        "uniqueCategories": int(df[target_col].nunique())
                    })
                    report_log.append(f"Label encoded target column '{target_col}'")
            except Exception as e:
                print(f"[FeatureEng] Target encoding error: {e}")

        # 3. Feature Scaling
        try:
            num_cols = list(df.select_dtypes(include=[np.number]).columns)
            if target_col and target_col in num_cols:
                num_cols.remove(target_col)
        except Exception:
            num_cols = []
            
        if len(num_cols) > 0:
            try:
                scaler = StandardScaler() if scaling == 'standard' else MinMaxScaler()
                scaler_name = 'StandardScaler' if scaling == 'standard' else 'MinMaxScaler'
                df[num_cols] = scaler.fit_transform(df[num_cols])
                
                for i, col in enumerate(num_cols):
                    stat = {"column": str(col), "method": scaler_name}
                    if scaling == 'standard' and hasattr(scaler, 'mean_') and hasattr(scaler, 'scale_'):
                        stat["mean"] = round(float(scaler.mean_[i]), 4)
                        stat["std"] = round(float(scaler.scale_[i]), 4)
                    elif scaling == 'minmax' and hasattr(scaler, 'data_min_') and hasattr(scaler, 'data_max_'):
                        stat["min"] = round(float(scaler.data_min_[i]), 4)
                        stat["max"] = round(float(scaler.data_max_[i]), 4)
                    scalings.append(stat)
                    
                report_log.append(f"Scaled {len(num_cols)} numeric features using {scaler_name}")
            except Exception as e:
                print(f"[FeatureEng] Scaling error: {e}")
            
        # 4. Feature Selection (correlation filtering)
        feature_selection_result = {
            "removedFeatures": [],
            "remainingFeatures": len(df.columns),
            "reason": "No correlation filtering applied"
        }
        
        if feature_selection:
            try:
                numeric_df = df.select_dtypes(include=[np.number])
                if len(numeric_df.columns) > 1:
                    corr_matrix = numeric_df.corr().abs().fillna(0)
                    upper = corr_matrix.where(np.triu(np.ones(corr_matrix.shape), k=1).astype(bool))
                    to_drop = [str(column) for column in upper.columns if any(upper[column] > 0.95)]
                    if to_drop:
                        df = df.drop(columns=to_drop, errors='ignore')
                        dropped_features = to_drop
                        feature_selection_result = {
                            "removedFeatures": to_drop,
                            "remainingFeatures": len(df.columns),
                            "reason": f"Dropped {len(to_drop)} features with correlation > 0.95"
                        }
                        report_log.append(f"Dropped {len(to_drop)} highly correlated features: {', '.join(to_drop)}")
                    else:
                        feature_selection_result["reason"] = "No features exceeded 0.95 correlation threshold"
                        report_log.append("No highly correlated features found to remove")
            except Exception as e:
                print(f"[FeatureEng] Feature selection error: {e}")
                
        # Save engineered dataset
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        base, ext = os.path.splitext(file_path)
        out_path = f"{base}-engineered-{timestamp}.csv"
        df.to_csv(out_path, index=False)
        
        final_col_count = len(df.columns)
        features_added = max(0, final_col_count - original_col_count + len(dropped_features))
        
        print(f"[FeatureEng] Done: {len(imputations)} imputations, {len(encodings)} encodings, {len(scalings)} scalings, {len(dropped_features)} dropped")
        
        return {
            "engineered_file_path": out_path,
            "imputations": imputations,
            "encodings": encodings,
            "scalings": scalings,
            "featureSelection": feature_selection_result,
            "recommendations": report_log,
            "summary": {
                "totalOriginalFeatures": original_col_count,
                "engineeredFeaturesCount": final_col_count,
                "featuresAdded": features_added,
                "featuresRemoved": len(dropped_features)
            }
        }
