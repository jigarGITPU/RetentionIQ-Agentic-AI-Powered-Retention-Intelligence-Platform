import pandas as pd
import numpy as np
import os
import traceback
from utils.data_loader import load_dataset
from utils.helpers import get_target_column, safe_json_convert

class AnalyticsEngine:
    def generate(self, file_path, retention_type):
        df = load_dataset(file_path)
        
        # 1. Detect Retention Type & Target Column
        detected_type = retention_type.capitalize() if retention_type else 'Customer'
        target_col = get_target_column(df, retention_type)
        if not target_col:
            col_names_lower = [c.lower() for c in df.columns]
            if any('attrition' in c for c in col_names_lower):
                detected_type = 'Employee'
                target_col = [c for c in df.columns if 'attrition' in c.lower()][0]
            elif any('churn' in c or 'left' in c or 'exited' in c for c in col_names_lower):
                detected_type = 'Customer'
                target_col = [c for c in df.columns if 'churn' in c.lower() or 'left' in c.lower() or 'exited' in c.lower()][0]

        # 2. File Size
        file_size_kb = 0.0
        try:
            if file_path and os.path.exists(file_path):
                file_size_kb = round(os.path.getsize(file_path) / 1024.0, 2)
        except Exception:
            pass

        # 3. Classify Columns — safe detection
        numeric_cols = list(df.select_dtypes(include=[np.number]).columns)
        datetime_cols = []
        bool_cols = []
        cat_cols = []

        for col in df.columns:
            try:
                if pd.api.types.is_datetime64_any_dtype(df[col]):
                    datetime_cols.append(col)
            except Exception:
                pass

        # Safe boolean detection — only check columns with very few unique values
        for col in df.columns:
            try:
                if pd.api.types.is_bool_dtype(df[col]):
                    bool_cols.append(col)
                elif col not in numeric_cols and df[col].nunique() <= 2:
                    uniq = set(df[col].dropna().astype(str).str.lower().unique())
                    if uniq.issubset({'0', '1', 'true', 'false', 'yes', 'no'}):
                        bool_cols.append(col)
            except Exception:
                pass

        # Categorical columns
        for col in df.select_dtypes(include=['object', 'category']).columns:
            if col not in bool_cols and col not in datetime_cols:
                cat_cols.append(col)

        total_rows = len(df)
        total_cols = len(df.columns)
        total_missing = int(df.isnull().sum().sum())
        duplicate_rows = int(df.duplicated().sum())
        unique_records = total_rows - duplicate_rows
        
        missing_percent = (total_missing / (total_rows * total_cols * 1.0)) * 100 if (total_rows * total_cols) > 0 else 0
        duplicate_percent = (duplicate_rows / (total_rows * 1.0)) * 100 if total_rows > 0 else 0
        health_score = max(0, min(100, int(round(100 - (missing_percent * 0.5) - (duplicate_percent * 2)))))

        types_map = {}
        for col in df.columns:
            if col in numeric_cols:
                types_map[col] = 'Numeric'
            elif col in bool_cols:
                types_map[col] = 'Boolean'
            elif col in datetime_cols:
                types_map[col] = 'DateTime'
            else:
                types_map[col] = 'Categorical'

        summary_stats = {
            "dataset_type": f"{detected_type} Retention",
            "total_rows": total_rows,
            "total_columns": total_cols,
            "file_size_kb": file_size_kb,
            "numeric_columns_count": len(numeric_cols),
            "categorical_columns_count": len(cat_cols),
            "date_columns_count": len(datetime_cols),
            "boolean_columns_count": len(bool_cols),
            "missing_values": total_missing,
            "duplicate_rows": duplicate_rows,
            "unique_records": unique_records,
            "health_score": health_score,
            "types": types_map
        }

        # 4. Correlation Matrix
        corr_matrix = {}
        correlation_highlights = {"strong_positive": [], "strong_negative": [], "weak": []}
        try:
            numeric_df = df[numeric_cols] if numeric_cols else pd.DataFrame()
            if not numeric_df.empty and len(numeric_cols) > 1:
                corr_df = numeric_df.corr().fillna(0)
                # Convert to plain Python dict of dicts
                for row_col in corr_df.index:
                    corr_matrix[str(row_col)] = {}
                    for c in corr_df.columns:
                        corr_matrix[str(row_col)][str(c)] = round(float(corr_df.loc[row_col, c]), 4)

                cols_list = list(corr_df.columns)
                strong_positive = []
                strong_negative = []
                weak_list = []
                seen = set()
                for i in range(len(cols_list)):
                    for j in range(i + 1, len(cols_list)):
                        c1, c2 = str(cols_list[i]), str(cols_list[j])
                        pk = (c1, c2) if c1 < c2 else (c2, c1)
                        if pk in seen:
                            continue
                        seen.add(pk)
                        val = float(corr_df.iloc[i, j])
                        item = {"feature1": c1, "feature2": c2, "correlation": round(val, 4)}
                        if val >= 0.5:
                            strong_positive.append(item)
                        elif val <= -0.5:
                            strong_negative.append(item)
                        elif -0.2 < val < 0.2:
                            weak_list.append(item)
                correlation_highlights = {
                    "strong_positive": sorted(strong_positive, key=lambda x: x["correlation"], reverse=True)[:10],
                    "strong_negative": sorted(strong_negative, key=lambda x: x["correlation"])[:10],
                    "weak": weak_list[:10]
                }
        except Exception as e:
            print(f"[Analytics] Correlation error: {e}")
            traceback.print_exc()

        # 5. Distributions & Numeric Stats
        distributions = {}
        numeric_analysis = {}
        outlier_affected_cols = []
        total_outliers_sum = 0

        for col in numeric_cols:
            try:
                series = df[col].dropna()
                if series.empty or len(series) < 2:
                    continue

                # Histogram bins
                n_bins = min(15, max(5, int(series.nunique())))
                counts, bins = np.histogram(series, bins=n_bins)
                bin_labels = [f"{round(float(bins[i]), 1)}-{round(float(bins[i+1]), 1)}" for i in range(len(bins)-1)]
                hist_data = [{"name": bin_labels[i], "value": int(counts[i])} for i in range(len(counts))]

                mean_val = float(series.mean())
                std_val = float(series.std())
                var_val = float(series.var())
                min_val = float(series.min())
                max_val = float(series.max())
                median_val = float(series.median())
                
                mode_result = series.mode()
                mode_val = float(mode_result.iloc[0]) if not mode_result.empty else mean_val

                q1_val = float(series.quantile(0.25))
                q3_val = float(series.quantile(0.75))
                iqr_val = q3_val - q1_val
                range_val = max_val - min_val

                skew_val = float(series.skew()) if len(series) > 2 else 0.0
                kurt_val = float(series.kurtosis()) if len(series) > 3 else 0.0

                # Fix NaN/Inf
                if np.isnan(mean_val) or np.isinf(mean_val): mean_val = 0.0
                if np.isnan(std_val) or np.isinf(std_val): std_val = 0.0
                if np.isnan(var_val) or np.isinf(var_val): var_val = 0.0
                if np.isnan(skew_val) or np.isinf(skew_val): skew_val = 0.0
                if np.isnan(kurt_val) or np.isinf(kurt_val): kurt_val = 0.0
                if np.isnan(min_val) or np.isinf(min_val): min_val = 0.0
                if np.isnan(max_val) or np.isinf(max_val): max_val = 0.0
                if np.isnan(median_val) or np.isinf(median_val): median_val = 0.0
                if np.isnan(mode_val) or np.isinf(mode_val): mode_val = 0.0
                if np.isnan(q1_val) or np.isinf(q1_val): q1_val = 0.0
                if np.isnan(q3_val) or np.isinf(q3_val): q3_val = 0.0
                if np.isnan(iqr_val) or np.isinf(iqr_val): iqr_val = 0.0
                if np.isnan(range_val) or np.isinf(range_val): range_val = 0.0

                # Outliers (IQR)
                lower_bound = q1_val - 1.5 * iqr_val
                upper_bound = q3_val + 1.5 * iqr_val
                outlier_count = int(((series < lower_bound) | (series > upper_bound)).sum())
                total_outliers_sum += outlier_count

                if outlier_count > 0:
                    outlier_affected_cols.append({
                        "column": str(col),
                        "count": outlier_count,
                        "percentage": round((outlier_count / len(series)) * 100, 2)
                    })

                distributions[str(col)] = {
                    "chartData": hist_data,
                    "stats": {
                        "mean": round(mean_val, 2),
                        "median": round(median_val, 2),
                        "std": round(std_val, 2),
                        "min": round(min_val, 2),
                        "max": round(max_val, 2),
                        "skewness": round(skew_val, 3),
                        "kurtosis": round(kurt_val, 3),
                        "outliersCount": outlier_count
                    },
                    "boxPlot": {
                        "min": round(min_val, 2),
                        "q1": round(q1_val, 2),
                        "median": round(median_val, 2),
                        "q3": round(q3_val, 2),
                        "max": round(max_val, 2),
                        "outliersCount": outlier_count
                    }
                }

                numeric_analysis[str(col)] = {
                    "mean": round(mean_val, 2),
                    "median": round(median_val, 2),
                    "mode": round(mode_val, 2),
                    "std": round(std_val, 2),
                    "variance": round(var_val, 2),
                    "min": round(min_val, 2),
                    "max": round(max_val, 2),
                    "range": round(range_val, 2),
                    "q1": round(q1_val, 2),
                    "q3": round(q3_val, 2),
                    "iqr": round(iqr_val, 2)
                }
            except Exception as e:
                print(f"[Analytics] Error processing numeric column '{col}': {e}")
                continue

        # 6. Categorical Analysis
        categorical_analysis = {}
        # Combine explicit cat_cols + low-cardinality non-numeric cols
        all_cat_candidates = list(cat_cols)
        for col in df.columns:
            if col not in numeric_cols and col not in all_cat_candidates:
                try:
                    if df[col].nunique() < 25:
                        all_cat_candidates.append(col)
                except Exception:
                    pass
        # deduplicate preserving order
        seen_cats = set()
        unique_cat_candidates = []
        for c in all_cat_candidates:
            if c not in seen_cats:
                seen_cats.add(c)
                unique_cat_candidates.append(c)

        for col in unique_cat_candidates:
            try:
                series = df[col].dropna().astype(str)
                if series.empty:
                    continue
                
                vc = series.value_counts()
                total_count = len(series)
                
                val_counts_list = []
                for val, cnt in vc.head(15).items():
                    val_counts_list.append({
                        "value": str(val),
                        "count": int(cnt),
                        "percentage": round((int(cnt) / total_count) * 100, 2)
                    })

                top_cat = str(vc.index[0]) if len(vc) > 0 else "N/A"
                top_freq = int(vc.iloc[0]) if len(vc) > 0 else 0
                least_cat = str(vc.index[-1]) if len(vc) > 0 else "N/A"
                least_freq = int(vc.iloc[-1]) if len(vc) > 0 else 0

                categorical_analysis[str(col)] = {
                    "uniqueCount": int(series.nunique()),
                    "topCategory": top_cat,
                    "topFrequency": top_freq,
                    "leastCategory": least_cat,
                    "leastFrequency": least_freq,
                    "valueCounts": val_counts_list
                }
            except Exception as e:
                print(f"[Analytics] Error processing categorical column '{col}': {e}")
                continue

        # 7. Outlier Summary
        outlier_analysis = {
            "totalOutliers": total_outliers_sum,
            "affectedColumns": sorted(outlier_affected_cols, key=lambda x: x["count"], reverse=True),
            "recommendations": []
        }
        if outlier_affected_cols:
            top_outlier_cols = ', '.join([c['column'] for c in outlier_affected_cols[:3]])
            outlier_analysis["recommendations"].append(f"Columns with high outliers: {top_outlier_cols}.")
            outlier_analysis["recommendations"].append("Consider IQR trimming or Winsorization for models sensitive to skewness.")
        else:
            outlier_analysis["recommendations"].append("No significant statistical outliers detected.")
            outlier_analysis["recommendations"].append("Numeric distributions fall within standard bounds.")

        # 8. Feature Relationships & Business Insights
        feature_relationships = []
        business_insights = []

        if target_col and target_col in df.columns:
            try:
                target_series = df[target_col].dropna()
                # Convert target to binary — handle ALL string-like dtypes
                is_numeric_dtype = pd.api.types.is_numeric_dtype(target_series)
                if is_numeric_dtype:
                    # Numeric target: just cast to int
                    target_binary = target_series.astype(int)
                else:
                    # String/object/category/arrow-string target: match against known positive labels
                    positive_vals = {'1', 'true', 'yes', 'churned', 'attrition', 'left'}
                    target_binary = target_series.astype(str).str.lower().str.strip().isin(positive_vals).astype(int)
                
                df_temp = df.copy()
                df_temp['_target_bin'] = np.nan
                df_temp.loc[target_binary.index, '_target_bin'] = target_binary.values

                # Categorical vs Target
                for cat in unique_cat_candidates:
                    if cat == target_col or cat not in df_temp.columns:
                        continue
                    try:
                        grp = df_temp.groupby(cat)['_target_bin'].agg(['mean', 'count'])
                        min_samples = max(2, int(total_rows * 0.02))
                        grp = grp[grp['count'] >= min_samples]
                        if grp.empty or len(grp) < 2:
                            continue
                        max_risk_cat = str(grp['mean'].idxmax())
                        max_risk_rate = round(float(grp['mean'].max()) * 100, 1)
                        min_risk_cat = str(grp['mean'].idxmin())
                        min_risk_rate = round(float(grp['mean'].min()) * 100, 1)

                        if max_risk_rate > min_risk_rate + 5:
                            insight_text = f"Highest {target_col} rate ({max_risk_rate}%) in '{cat}' = '{max_risk_cat}' vs '{min_risk_cat}' ({min_risk_rate}%)."
                            business_insights.append(insight_text)
                            feature_relationships.append({
                                "feature1": str(cat),
                                "feature2": str(target_col),
                                "type": "Categorical vs Target",
                                "insight": insight_text
                            })
                    except Exception:
                        continue

                # Numeric vs Target
                for num in numeric_cols:
                    if num == target_col or num not in df_temp.columns:
                        continue
                    try:
                        mean_pos = df_temp[df_temp['_target_bin'] == 1][num].mean()
                        mean_neg = df_temp[df_temp['_target_bin'] == 0][num].mean()
                        if pd.isna(mean_pos) or pd.isna(mean_neg) or mean_neg == 0:
                            continue
                        diff_pct = round(((mean_pos - mean_neg) / (abs(mean_neg) + 1e-9)) * 100, 1)
                        if abs(diff_pct) > 10:
                            direction = "higher" if diff_pct > 0 else "lower"
                            insight_text = f"Average '{num}' is {abs(diff_pct)}% {direction} for positive {target_col} ({round(mean_pos, 2)} vs {round(mean_neg, 2)})."
                            business_insights.append(insight_text)
                            feature_relationships.append({
                                "feature1": str(num),
                                "feature2": str(target_col),
                                "type": "Numeric vs Target",
                                "insight": insight_text
                            })
                    except Exception:
                        continue
            except Exception as e:
                print(f"[Analytics] Feature relationship error: {e}")
                traceback.print_exc()

        # Fallback insights
        if len(business_insights) < 3:
            business_insights.append(f"Dataset '{os.path.basename(file_path)}' has overall data health score of {health_score}/100.")
            if total_missing > 0:
                business_insights.append(f"Detected {total_missing} missing values. Imputation recommended before training.")
            else:
                business_insights.append("Zero missing values across all columns — clean baseline for modeling.")
            if duplicate_rows > 0:
                business_insights.append(f"Found {duplicate_rows} duplicate rows that should be reviewed.")

        print(f"[Analytics] Completed: {len(numeric_analysis)} numeric cols, {len(categorical_analysis)} categorical cols, {len(corr_matrix)} correlation features, {len(business_insights)} insights")

        return {
            "summary_statistics": summary_stats,
            "correlation_matrix": corr_matrix,
            "correlation_highlights": correlation_highlights,
            "distributions": distributions,
            "categorical_analysis": categorical_analysis,
            "numeric_analysis": numeric_analysis,
            "outlier_analysis": outlier_analysis,
            "feature_relationships": feature_relationships,
            "business_insights": business_insights[:12]
        }
