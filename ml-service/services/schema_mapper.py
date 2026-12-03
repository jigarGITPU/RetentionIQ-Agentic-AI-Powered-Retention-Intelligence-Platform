from rapidfuzz import fuzz

class SchemaMapper:
    def __init__(self):
        self.customer_schema = ['CustomerID', 'Gender', 'Age', 'Tenure', 'MonthlyCharges', 'Contract', 'Email', 'Phone', 'Churn']
        self.employee_schema = ['EmployeeID', 'Department', 'JobRole', 'Education', 'MonthlyIncome', 'YearsAtCompany', 'OverTime', 'PerformanceRating', 'Attrition']
        self.aliases = {
            'CustomerID': ['Cust_ID', 'ID', 'Client_ID', 'Customer_ID', 'Customer_Id'],
            'EmployeeID': ['Emp_ID', 'ID', 'Staff_ID', 'Employee_ID', 'Employee_Id'],
            'Attrition': ['Attrition', 'attrition', 'ATTRITION', 'Left', 'left', 'Status', 'status'],
            'Churn': ['Churn', 'churn', 'CHURN', 'ChurnLabel', 'Churn_Label', 'Exited', 'exited']
        }
    
    def map_schema(self, column_names, retention_type):
        target_schema = list(self.customer_schema if retention_type == 'customer' else self.employee_schema)
        mappings = {}
        assigned_targets = set()
        
        # Step 1: Exact matches (highest priority)
        for col in column_names:
            for t_col in target_schema:
                if t_col not in assigned_targets and col.strip().lower() == t_col.lower():
                    mappings[col] = {
                        'sourceColumn': col,
                        'targetColumn': t_col,
                        'confidence': 100.0,
                        'method': 'exact',
                        'status': 'auto'
                    }
                    assigned_targets.add(t_col)
                    break
        
        # Step 2: Alias matches for unassigned target columns
        for col in column_names:
            if col in mappings:
                continue
            for t_col in target_schema:
                if t_col in assigned_targets:
                    continue
                aliases = [a.lower() for a in self.aliases.get(t_col, [])]
                if col.strip().lower() in aliases:
                    mappings[col] = {
                        'sourceColumn': col,
                        'targetColumn': t_col,
                        'confidence': 95.0,
                        'method': 'alias',
                        'status': 'auto'
                    }
                    assigned_targets.add(t_col)
                    break
                    
        # Step 3: Fuzzy matches for remaining columns against unassigned targets
        for col in column_names:
            if col in mappings:
                continue
            best_match = None
            best_score = 0
            
            for t_col in target_schema:
                if t_col in assigned_targets:
                    continue
                r = fuzz.ratio(col.lower(), t_col.lower())
                pr = fuzz.partial_ratio(col.lower(), t_col.lower())
                ts = fuzz.token_sort_ratio(col.lower(), t_col.lower())
                score = (r * 0.5) + (pr * 0.3) + (ts * 0.2)
                
                if score > best_score:
                    best_score = score
                    best_match = t_col
                    
            status = 'unmapped'
            if best_score >= 85:
                status = 'auto'
                assigned_targets.add(best_match)
            elif best_score >= 65:
                status = 'suggested'
                
            mappings[col] = {
                'sourceColumn': col,
                'targetColumn': best_match if status != 'unmapped' else None,
                'confidence': round(best_score, 2),
                'method': 'fuzzy' if status != 'unmapped' else 'none',
                'status': status
            }
            
        # Return in original column order
        return [mappings[col] for col in column_names]
