import os
import random
import pandas as pd
import numpy as np

os.makedirs('test_data', exist_ok=True)
os.makedirs('phase9_evidence', exist_ok=True)
os.makedirs('phase9_evidence/screenshots', exist_ok=True)
os.makedirs('phase9_evidence/logs', exist_ok=True)
os.makedirs('phase9_evidence/data', exist_ok=True)

np.random.seed(42)
random.seed(42)

# ==========================================
# 1. Customer Churn Test Dataset (200 rows)
# ==========================================
n_customers = 200
customer_ids = [f"CUST-{1000 + i}" for i in range(n_customers)]
genders = [random.choice(['Male', 'Female']) for _ in range(n_customers)]
ages = [random.randint(18, 75) for _ in range(n_customers)]
tenures = [random.randint(1, 72) for _ in range(n_customers)]
contracts = [random.choice(['Month-to-month', 'One year', 'Two year']) for _ in range(n_customers)]
monthly_charges = [round(random.uniform(20.0, 120.0), 2) for _ in range(n_customers)]
total_charges = [round(t * m + random.uniform(-10, 10), 2) for t, m in zip(tenures, monthly_charges)]
phones = [f"+1-555-{1000000 + i:07d}" for i in range(n_customers)]
emails = [f"user_{1000 + i}@testdomain.example" for i in range(n_customers)]

# Deterministic risk-influenced churn
churns = []
for i in range(n_customers):
    risk_score = 0
    if contracts[i] == 'Month-to-month': risk_score += 40
    if monthly_charges[i] > 80: risk_score += 25
    if tenures[i] < 12: risk_score += 30
    if ages[i] > 60: risk_score += 10
    prob = min(0.95, max(0.05, risk_score / 100.0))
    churns.append('Yes' if random.random() < prob else 'No')

# Inject realistic missing values (5%)
for idx in random.sample(range(n_customers), 10):
    total_charges[idx] = np.nan

df_customer = pd.DataFrame({
    'CustomerID': customer_ids,
    'Gender': genders,
    'Age': ages,
    'Tenure': tenures,
    'Contract': contracts,
    'MonthlyCharges': monthly_charges,
    'TotalCharges': total_charges,
    'Phone': phones,
    'Email': emails,
    'Churn': churns
})

customer_path = 'test_data/customer_churn_test.csv'
df_customer.to_csv(customer_path, index=False)
df_customer.to_csv('phase9_evidence/data/customer_churn_test.csv', index=False)
print(f"Created customer test dataset: {customer_path} ({len(df_customer)} rows)")

# ==========================================
# 2. Employee Attrition Test Dataset (150 rows)
# ==========================================
n_employees = 150
emp_ids = [f"EMP-{2000 + i}" for i in range(n_employees)]
departments = [random.choice(['Sales', 'Research & Development', 'Human Resources']) for _ in range(n_employees)]
job_roles = [random.choice(['Sales Executive', 'Research Scientist', 'Laboratory Technician', 'Manager', 'Developer']) for _ in range(n_employees)]
educations = [random.choice(['Bachelor', 'Master', 'Doctor', 'High School']) for _ in range(n_employees)]
monthly_incomes = [random.randint(2500, 15000) for _ in range(n_employees)]
years_at_company = [random.randint(1, 20) for _ in range(n_employees)]
overtimes = [random.choice(['Yes', 'No']) for _ in range(n_employees)]
performance_ratings = [random.choice([3, 4]) for _ in range(n_employees)]

attritions = []
for i in range(n_employees):
    risk = 0
    if overtimes[i] == 'Yes': risk += 35
    if monthly_incomes[i] < 4000: risk += 35
    if years_at_company[i] < 3: risk += 25
    prob = min(0.90, max(0.05, risk / 100.0))
    attritions.append('Yes' if random.random() < prob else 'No')

# Inject missing values (3%)
for idx in random.sample(range(n_employees), 5):
    monthly_incomes[idx] = np.nan

df_employee = pd.DataFrame({
    'EmployeeID': emp_ids,
    'Department': departments,
    'JobRole': job_roles,
    'Education': educations,
    'MonthlyIncome': monthly_incomes,
    'YearsAtCompany': years_at_company,
    'OverTime': overtimes,
    'PerformanceRating': performance_ratings,
    'Attrition': attritions
})

employee_path = 'test_data/employee_attrition_test.csv'
df_employee.to_csv(employee_path, index=False)
df_employee.to_csv('phase9_evidence/data/employee_attrition_test.csv', index=False)
print(f"Created employee test dataset: {employee_path} ({len(df_employee)} rows)")
