import pandas as pd
import numpy as np
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.metrics import silhouette_score
from utils.data_loader import load_dataset
from utils.helpers import get_target_column

class SegmentationEngine:
    def run(self, file_path, retention_type, n_clusters=None):
        df = load_dataset(file_path)
        target_col = get_target_column(df, retention_type)
        
        # Prepare data
        features = df.copy()
        if target_col and target_col in features.columns:
            features = features.drop(columns=[target_col])
            
        for col in features.columns:
            if not pd.api.types.is_numeric_dtype(features[col]):
                le = LabelEncoder()
                features[col] = le.fit_transform(features[col].astype(str))
                
        numeric_cols = features.select_dtypes(include=[np.number]).columns
        features[numeric_cols] = features[numeric_cols].fillna(features[numeric_cols].mean())
        features = features.fillna(0)
        scaler = StandardScaler()
        X_scaled = scaler.fit_transform(features)
        
        elbow_data = []
        best_k = n_clusters
        
        if not best_k:
            inertias = []
            silhouettes = []
            K = range(2, min(11, len(df)))
            for k in K:
                km = KMeans(n_clusters=k, random_state=42)
                km.fit(X_scaled)
                inertias.append(km.inertia_)
                silhouettes.append(silhouette_score(X_scaled, km.labels_))
                elbow_data.append({"k": k, "inertia": float(km.inertia_), "silhouette": float(silhouettes[-1])})
            
            best_k = K[np.argmax(silhouettes)]
            
        km = KMeans(n_clusters=best_k, random_state=42)
        labels = km.fit_predict(X_scaled)
        
        clusters = []
        for i in range(best_k):
            cluster_mask = (labels == i)
            size = int(cluster_mask.sum())
            pct = round((size / len(df)) * 100, 2)
            
            cluster_data = df[cluster_mask]
            numeric_cluster_data = cluster_data.select_dtypes(include=[np.number])
            stats = numeric_cluster_data.describe().loc['mean'].to_dict() if not numeric_cluster_data.empty else {}

            
            clusters.append({
                "id": i,
                "size": size,
                "percentage": pct,
                "label": f"Cluster {i+1}",
                "statistics": {k: float(v) for k, v in stats.items() if not np.isnan(v)}
            })
            
        return {
            "n_clusters": best_k,
            "clusters": clusters,
            "elbow_data": elbow_data,
            "silhouette_score": float(silhouette_score(X_scaled, labels))
        }
