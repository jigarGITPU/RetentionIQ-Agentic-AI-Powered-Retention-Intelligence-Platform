import numpy as np
import pandas as pd
import math
from datetime import datetime

def safe_json_convert(obj):
    if isinstance(obj, np.integer):
        return int(obj)
    elif isinstance(obj, np.floating):
        if np.isnan(obj) or np.isinf(obj):
            return None
        return float(obj)
    elif isinstance(obj, np.ndarray):
        return obj.tolist()
    elif pd.isna(obj):
        return None
    elif isinstance(obj, (datetime, pd.Timestamp)):
        return obj.isoformat()
    return obj

def round_number(val, decimals=4):
    if val is None or not isinstance(val, (int, float)) or math.isnan(val) or math.isinf(val):
        return None
    return round(float(val), decimals)

def get_target_column(df: pd.DataFrame, retention_type: str) -> str:
    target_candidates = {
        'customer': ['Churn', 'churn', 'CHURN', 'ChurnLabel', 'Churn_Label', 'Exited', 'exited', 'Left', 'left'],
        'employee': ['Attrition', 'attrition', 'ATTRITION', 'Status', 'Left', 'left']
    }
    
    retention_type = str(retention_type).lower()
    candidates = target_candidates.get(retention_type, ['Churn', 'Attrition'])
    
    for col in df.columns:
        if col in candidates:
            return col
            
    for col in df.columns:
        if col.lower() in [c.lower() for c in candidates]:
            return col
            
    return None
