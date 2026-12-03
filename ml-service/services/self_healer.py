import pandas as pd
import numpy as np
import os
import re
from datetime import datetime
from utils.data_loader import load_dataset

class SelfHealer:
    def heal(self, file_path, schema_mapping):
        df = load_dataset(file_path)
        repairs = []
        
        # Apply schema mapping safely:
        # Never rename another column to a targetColumn if the targetColumn already exists in the DataFrame!
        rename_map = {}
        existing_cols = list(df.columns)
        claimed_targets = set()
        
        for m in (schema_mapping or []):
            src = m.get('sourceColumn')
            tgt = m.get('targetColumn')
            status = m.get('status')
            
            if not src or not tgt or src not in df.columns:
                continue
            if src == tgt:
                claimed_targets.add(tgt)
                continue
            # If targetColumn already exists as an independent column in the DataFrame, DO NOT overwrite it!
            if tgt in df.columns or tgt in claimed_targets:
                continue
            if status == 'auto':
                rename_map[src] = tgt
                claimed_targets.add(tgt)

        if rename_map:
            df = df.rename(columns=rename_map)
            repairs.append({
                "column": "schema_alignment",
                "repair_type": "column_renaming",
                "affected_rows": len(df),
                "details": f"Aligned columns: {rename_map}"
            })
        # Deduplicate column names if any collided
        df = df.loc[:, ~df.columns.duplicated()]
        
        for col in list(df.columns):
            s = df[col]
            if not isinstance(s, pd.Series):
                continue

            # Fix datatypes (convert string numbers to numeric)
            if s.dtype == 'object':
                numeric_converted = pd.to_numeric(s, errors='coerce')
                if numeric_converted.notna().sum() > len(df) * 0.5:
                    repairs.append({"column": col, "repair_type": "datatype_conversion", "affected_rows": int(numeric_converted.notna().sum()), "details": "Converted string to numeric"})
                    df[col] = numeric_converted
            
            # Standardize dates
            if 'date' in str(col).lower():
                converted_dates = pd.to_datetime(s, errors='coerce')
                if converted_dates.notna().sum() > 0:
                    df[col] = converted_dates.dt.strftime('%Y-%m-%d')
                    repairs.append({"column": col, "repair_type": "date_standardization", "affected_rows": int(converted_dates.notna().sum()), "details": "Standardized to YYYY-MM-DD"})
            
            # Normalize phone numbers
            if 'phone' in str(col).lower():
                df[col] = s.astype(str).apply(lambda x: re.sub(r'[^\d+]', '', x) if pd.notna(x) and str(x).strip() != '' else x)
                repairs.append({"column": col, "repair_type": "phone_normalization", "affected_rows": len(df), "details": "Stripped non-numeric chars"})
            
            # Normalize emails
            if 'email' in str(col).lower():
                df[col] = s.astype(str).str.lower().str.strip()
                repairs.append({"column": col, "repair_type": "email_normalization", "affected_rows": len(df), "details": "Lowercased and stripped spaces"})
            
            # Correct boolean values
            if s.nunique() <= 4:
                val_map = {'yes': True, 'y': True, '1': True, '1.0': True, 'no': False, 'n': False, '0': False, '0.0': False}
                unique_vals = set(str(v).lower() for v in s.dropna().unique())
                if unique_vals.issubset(val_map.keys()):
                    df[col] = s.map(lambda x: val_map.get(str(x).lower(), x))
                    repairs.append({"column": col, "repair_type": "boolean_correction", "affected_rows": len(df), "details": "Converted to True/False"})
            
            # Remove hidden chars
            if hasattr(df[col], 'dtype') and df[col].dtype == 'object':
                df[col] = df[col].apply(lambda x: re.sub(r'[\r\n\t]', ' ', str(x)).strip() if pd.notna(x) else x)
        
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        base, ext = os.path.splitext(file_path)
        healed_file_path = f"{base}-healed-{timestamp}{ext}"
        
        if ext == '.csv':
            df.to_csv(healed_file_path, index=False)
        else:
            df.to_excel(healed_file_path, index=False)
            
        return {
            "healed_file_path": healed_file_path,
            "repairs": repairs,
            "summary": f"Applied {len(repairs)} repair operations"
        }
