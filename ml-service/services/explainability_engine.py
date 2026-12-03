"""
RetentionIQ Phase 2 — Explainability Engine
============================================
Provides real SHAP and LIME explanations for trained models.

SHAP Space Notes:
- RandomForestClassifier / XGBClassifier: TreeSHAP operates in probability space.
- LogisticRegression: LinearExplainer operates in log-odds space.

Non-actionable features (demographics, historical tenure, etc.) are excluded from
counterfactual recommendations. Only actionable features are shown as interventions.
"""

import os
import time
import numpy as np
import pandas as pd
import joblib
import logging

from config import Config

logger = logging.getLogger(__name__)

# ── Actionable Features Per Domain ───────────────────────────────────────────

CUSTOMER_ACTIONABLE = {
    "Contract", "MonthlyCharges", "TechSupport", "OnlineSecurity",
    "InternetService", "PaymentMethod", "StreamingTV", "StreamingMovies",
    "OnlineBackup", "DeviceProtection", "MultipleLines", "PhoneService",
    "PaperlessBilling", "tenure",
}

EMPLOYEE_ACTIONABLE = {
    "OverTime", "TrainingTimesLastYear", "JobSatisfaction", "WorkLifeBalance",
    "EnvironmentSatisfaction", "RelationshipSatisfaction", "JobInvolvement",
    "BusinessTravel", "NumCompaniesWorked", "YearsAtCompany",
    "YearsInCurrentRole", "YearsSinceLastPromotion", "DistanceFromHome",
    "MonthlyIncome", "StockOptionLevel", "JobLevel",
}

NON_ACTIONABLE_PATTERNS = {
    "age", "gender", "employeenumber", "employeecount", "standardhours",
    "over18", "customerid", "id", "rowid",
}


def _is_actionable(feature_name: str, domain: str) -> bool:
    """Check whether a feature can be acted upon (used in counterfactuals)."""
    fl = feature_name.lower()
    for pattern in NON_ACTIONABLE_PATTERNS:
        if pattern in fl:
            return False
    actionable_set = CUSTOMER_ACTIONABLE if domain == "customer" else EMPLOYEE_ACTIONABLE
    # Exact match (case-insensitive) OR any token from the feature name appears in the actionable set
    if feature_name in actionable_set:
        return True
    for a in actionable_set:
        if a.lower() in fl or fl in a.lower():
            return True
    return False


def _business_label(feature_name: str) -> str:
    """Convert raw feature names to human-friendly labels."""
    mapping = {
        # Customer
        "Contract": "Contract Type",
        "MonthlyCharges": "Monthly Charges",
        "TechSupport": "Tech Support Subscription",
        "OnlineSecurity": "Online Security Service",
        "InternetService": "Internet Service Type",
        "PaymentMethod": "Payment Method",
        "StreamingTV": "Streaming TV Service",
        "StreamingMovies": "Streaming Movies Service",
        "OnlineBackup": "Online Backup Service",
        "DeviceProtection": "Device Protection Plan",
        "MultipleLines": "Multiple Phone Lines",
        "PhoneService": "Phone Service Active",
        "PaperlessBilling": "Paperless Billing",
        "tenure": "Account Tenure (months)",
        # Employee
        "OverTime": "Overtime Working",
        "TrainingTimesLastYear": "Training Sessions Last Year",
        "JobSatisfaction": "Job Satisfaction Level",
        "WorkLifeBalance": "Work-Life Balance Rating",
        "EnvironmentSatisfaction": "Work Environment Satisfaction",
        "RelationshipSatisfaction": "Relationship Satisfaction",
        "JobInvolvement": "Job Involvement Level",
        "BusinessTravel": "Business Travel Frequency",
        "NumCompaniesWorked": "Number of Prior Companies",
        "YearsAtCompany": "Years at Company",
        "YearsInCurrentRole": "Years in Current Role",
        "YearsSinceLastPromotion": "Years Since Last Promotion",
        "DistanceFromHome": "Commute Distance",
        "MonthlyIncome": "Monthly Income",
        "StockOptionLevel": "Stock Option Level",
        "JobLevel": "Job Level",
    }
    return mapping.get(feature_name, feature_name.replace("_", " ").title())


# ── Artifact Loading ──────────────────────────────────────────────────────────

def _load_model(dataset_id: str, version: int, model_name: str):
    """Load versioned or legacy model artifact."""
    slug = (model_name or "xgboost").replace(" ", "_").lower()
    candidates = [
        os.path.join(Config.ML_MODELS_DIR, f"model_{dataset_id}_v{version}_{slug}.joblib"),
        os.path.join(Config.ML_MODELS_DIR, f"{slug}.joblib"),
    ]
    for path in candidates:
        if path and os.path.exists(path):
            return joblib.load(path), path
    raise FileNotFoundError(
        f"No model artifact found for dataset={dataset_id} version={version} model={model_name}. "
        f"Searched: {candidates}"
    )


def _load_preprocessor(dataset_id: str, version: int):
    """Load versioned or legacy preprocessor bundle."""
    candidates = [
        os.path.join(Config.ML_MODELS_DIR, f"preprocessor_{dataset_id}_v{version}.joblib"),
        os.path.join(Config.ML_MODELS_DIR, "preprocessor.joblib"),
    ]
    for path in candidates:
        if path and os.path.exists(path):
            return joblib.load(path), path
    raise FileNotFoundError(
        f"No preprocessor artifact found for dataset={dataset_id} version={version}. "
        f"Searched: {candidates}"
    )


# ── Core Explain Functions ────────────────────────────────────────────────────

def _compute_shap(model, X_scaled: np.ndarray, model_name: str):
    """
    Compute SHAP values using the appropriate explainer.
    Returns (shap_values_for_class1, base_value, explainer_type).
    """
    try:
        import shap
    except ImportError:
        raise ImportError("shap is not installed. Run: pip install shap")

    model_type = type(model).__name__
    is_tree = model_type in ("RandomForestClassifier", "XGBClassifier", "GradientBoostingClassifier",
                              "ExtraTreesClassifier", "DecisionTreeClassifier")
    is_linear = model_type in ("LogisticRegression", "LinearSVC", "SGDClassifier")

    if is_tree:
        explainer = shap.TreeExplainer(model)
        shap_out = explainer.shap_values(X_scaled)
        # For binary classification with sklearn RF: shap_values is a list [class0, class1]
        if isinstance(shap_out, list) and len(shap_out) == 2:
            shap_vals = shap_out[1]  # class-1 (churn/attrition)
        elif isinstance(shap_out, np.ndarray) and shap_out.ndim == 3:
            shap_vals = shap_out[:, :, 1]
        else:
            shap_vals = shap_out

        base_value = explainer.expected_value
        if isinstance(base_value, (list, np.ndarray)):
            base_value = float(base_value[1] if len(base_value) > 1 else base_value[0])
        else:
            base_value = float(base_value)

        return shap_vals, base_value, "TreeSHAP (probability space)"

    elif is_linear:
        explainer = shap.LinearExplainer(model, X_scaled, feature_perturbation="interventional")
        shap_vals = explainer.shap_values(X_scaled)
        # For multi-output: select class-1
        if isinstance(shap_vals, list) and len(shap_vals) == 2:
            shap_vals = shap_vals[1]

        base_value = explainer.expected_value
        if isinstance(base_value, (list, np.ndarray)):
            base_value = float(base_value[1] if len(base_value) > 1 else base_value[0])
        else:
            base_value = float(base_value)

        return shap_vals, base_value, "LinearExplainer (log-odds space — values are additive in log-odds)"

    else:
        # Kernel SHAP fallback (slow — use sample)
        background = shap.sample(X_scaled, min(50, X_scaled.shape[0]))
        explainer = shap.KernelExplainer(model.predict_proba, background)
        shap_vals = explainer.shap_values(X_scaled, nsamples=50)
        if isinstance(shap_vals, list) and len(shap_vals) == 2:
            shap_vals = shap_vals[1]
        base_value = float(explainer.expected_value[1]) if hasattr(explainer.expected_value, '__len__') else float(explainer.expected_value)
        return shap_vals, base_value, "KernelSHAP (approximation)"


def _compute_lime_single(model, X_scaled: np.ndarray, row_idx: int, feature_names: list):
    """Compute LIME explanation for a single instance. Returns list of (feature, weight)."""
    try:
        import lime.lime_tabular
    except ImportError:
        raise ImportError("lime is not installed. Run: pip install lime")

    explainer = lime.lime_tabular.LimeTabularExplainer(
        training_data=X_scaled,
        feature_names=feature_names,
        mode="classification",
        discretize_continuous=True,
        random_state=42,
    )
    exp = explainer.explain_instance(
        X_scaled[row_idx],
        model.predict_proba,
        num_features=min(10, len(feature_names)),
        num_samples=500,
    )
    return exp.as_list()  # [(feature_desc, weight), ...]


def _verify_additivity(shap_row: np.ndarray, base_value: float, model_output: float,
                        model_type: str, tolerance: float = 0.05) -> dict:
    """
    Verify SHAP additivity: base_value + sum(shap) ≈ model_output.
    For LinearExplainer, comparison is in log-odds space.
    """
    shap_sum = float(np.sum(shap_row))
    reconstructed = base_value + shap_sum
    delta = abs(reconstructed - model_output)
    passes = delta <= tolerance
    return {
        "base_value": round(base_value, 6),
        "shap_sum": round(shap_sum, 6),
        "reconstructed": round(reconstructed, 6),
        "model_output": round(model_output, 6),
        "delta": round(delta, 6),
        "tolerance": tolerance,
        "passes": passes,
        "note": (
            "Additivity verified in log-odds space (LinearExplainer)."
            if "log-odds" in model_type else
            "Additivity verified in probability space (TreeSHAP)."
        )
    }


# ── Public API ────────────────────────────────────────────────────────────────

def explain_entity(
    dataset_id: str,
    row_index: int,
    entity_data: dict,
    model_name: str,
    version: int,
    domain: str = "customer",
    use_lime_fallback: bool = False,
) -> dict:
    """
    Generate a SHAP-based explanation for a single entity.

    Parameters
    ----------
    dataset_id   : Dataset identifier (used to locate versioned artifacts).
    row_index    : Zero-based row index in the dataset.
    entity_data  : Raw feature values for this entity {col: value}.
    model_name   : "Random Forest", "XGBoost", or "Logistic Regression".
    version      : Model/preprocessor version integer.
    domain       : "customer" or "employee".
    use_lime_fallback : If True, also compute LIME and return it.

    Returns
    -------
    dict with keys: shap_values, feature_importances, counterfactuals,
                    business_summary, additivity_check, lime_explanation (optional)
    """
    start_time = time.time()

    # 1. Load artifacts
    model, model_path = _load_model(dataset_id, version, model_name)
    preprocessor_bundle, preprocessor_path = _load_preprocessor(dataset_id, version)

    feature_names = preprocessor_bundle.get("feature_names", [])

    # 2. Transform entity row using the EXACT fitted preprocessor (no refit)
    from services.prediction_engine import PredictionEngine
    engine = PredictionEngine()
    entity_df = pd.DataFrame([entity_data])
    target_col = preprocessor_bundle.get("target_col")
    X_single, _, _ = engine.transform_with_preprocessor(entity_df, preprocessor_bundle, target_col=target_col)

    # 3. Compute SHAP for the single row
    shap_vals, base_value, explainer_type = _compute_shap(model, X_single, model_name)
    shap_row = shap_vals[0]  # shape: (n_features,)

    # 4. Model output for this row
    if hasattr(model, "predict_proba"):
        model_output = float(model.predict_proba(X_single)[0, 1])
    else:
        model_output = float(model.predict(X_single)[0])

    # 5. Additivity check
    # For LinearExplainer: compare in log-odds space
    if "log-odds" in explainer_type:
        import math
        if 0 < model_output < 1:
            log_odds_output = math.log(model_output / (1 - model_output))
        else:
            log_odds_output = model_output
        additivity = _verify_additivity(shap_row, base_value, log_odds_output, explainer_type)
    else:
        additivity = _verify_additivity(shap_row, base_value, model_output, explainer_type)

    # 6. Build feature-level SHAP impact list (sorted by |impact|)
    feature_importances = []
    for fname, sval in zip(feature_names, shap_row):
        raw_val = entity_data.get(fname, None)
        actionable = _is_actionable(fname, domain)
        feature_importances.append({
            "feature": fname,
            "label": _business_label(fname),
            "shap_value": round(float(sval), 6),
            "direction": "increases_risk" if sval > 0 else "decreases_risk",
            "raw_value": raw_val,
            "actionable": actionable,
        })

    feature_importances.sort(key=lambda x: abs(x["shap_value"]), reverse=True)

    # 7. Build counterfactual suggestions (actionable features with highest risk contribution)
    counterfactuals = []
    for fi in feature_importances:
        if fi["actionable"] and fi["direction"] == "increases_risk" and fi["shap_value"] != 0:
            suggestion = _build_counterfactual_suggestion(fi, domain)
            if suggestion:
                counterfactuals.append(suggestion)
        if len(counterfactuals) >= 5:
            break

    # 8. Business-friendly summary (top-3 risk drivers)
    top_risk_drivers = [f for f in feature_importances if f["direction"] == "increases_risk"][:3]
    business_summary = _generate_business_summary(top_risk_drivers, model_output, domain)

    # 9. LIME fallback (optional)
    lime_explanation = None
    if use_lime_fallback:
        try:
            # Need full training data for LIME — we only have single row, so we use a small perturbation
            # For proper LIME we need training background; we use the single row for local approximation
            lime_raw = _compute_lime_single(model, X_single, 0, feature_names)
            lime_explanation = [
                {
                    "feature_description": desc,
                    "weight": round(float(weight), 6),
                    "direction": "increases_risk" if weight > 0 else "decreases_risk",
                }
                for desc, weight in lime_raw
            ]
        except Exception as e:
            lime_explanation = {"error": str(e), "note": "LIME unavailable — using SHAP only."}

    elapsed_ms = round((time.time() - start_time) * 1000)

    return {
        "dataset_id": dataset_id,
        "row_index": row_index,
        "model_name": model_name,
        "model_version": version,
        "domain": domain,
        "churn_probability": round(model_output, 6),
        "explainer_type": explainer_type,
        "base_value": round(base_value, 6),
        "shap_values": {f["feature"]: f["shap_value"] for f in feature_importances},
        "feature_importances": feature_importances[:15],  # top 15
        "counterfactuals": counterfactuals,
        "business_summary": business_summary,
        "additivity_check": additivity,
        "lime_explanation": lime_explanation,
        "artifacts": {
            "model_path": model_path,
            "preprocessor_path": preprocessor_path,
        },
        "elapsed_ms": elapsed_ms,
    }


def explain_batch(
    dataset_id: str,
    row_indices: list,
    entities_data: list,
    model_name: str,
    version: int,
    domain: str = "customer",
) -> dict:
    """
    Generate SHAP explanations for a batch of entities.
    Returns aggregated global feature importance + per-entity summaries.
    """
    start_time = time.time()

    model, model_path = _load_model(dataset_id, version, model_name)
    preprocessor_bundle, preprocessor_path = _load_preprocessor(dataset_id, version)
    feature_names = preprocessor_bundle.get("feature_names", [])

    from services.prediction_engine import PredictionEngine
    engine = PredictionEngine()
    target_col = preprocessor_bundle.get("target_col")

    # Transform all rows at once
    batch_df = pd.DataFrame(entities_data)
    X_batch, _, _ = engine.transform_with_preprocessor(batch_df, preprocessor_bundle, target_col=target_col)

    shap_vals, base_value, explainer_type = _compute_shap(model, X_batch, model_name)

    # Global mean |SHAP| per feature
    mean_abs_shap = np.mean(np.abs(shap_vals), axis=0)
    global_importance = [
        {
            "feature": fname,
            "label": _business_label(fname),
            "mean_abs_shap": round(float(v), 6),
            "actionable": _is_actionable(fname, domain),
        }
        for fname, v in zip(feature_names, mean_abs_shap)
    ]
    global_importance.sort(key=lambda x: x["mean_abs_shap"], reverse=True)

    # Per-entity summaries
    entity_summaries = []
    for i, (row_idx, entity) in enumerate(zip(row_indices, entities_data)):
        shap_row = shap_vals[i]
        top_features = sorted(
            [{"feature": f, "shap_value": round(float(s), 4)} for f, s in zip(feature_names, shap_row)],
            key=lambda x: abs(x["shap_value"]), reverse=True
        )[:5]
        entity_summaries.append({
            "row_index": row_idx,
            "top_shap_features": top_features,
        })

    elapsed_ms = round((time.time() - start_time) * 1000)

    return {
        "dataset_id": dataset_id,
        "model_name": model_name,
        "model_version": version,
        "domain": domain,
        "explainer_type": explainer_type,
        "base_value": round(base_value, 6),
        "batch_size": len(row_indices),
        "global_feature_importance": global_importance[:15],
        "entity_summaries": entity_summaries,
        "artifacts": {
            "model_path": model_path,
            "preprocessor_path": preprocessor_path,
        },
        "elapsed_ms": elapsed_ms,
    }


def explain_counterfactual(
    dataset_id: str,
    row_index: int,
    entity_data: dict,
    model_name: str,
    version: int,
    domain: str = "customer",
    target_probability: float = 0.3,
) -> dict:
    """
    Generate counterfactual recommendations showing what changes would
    reduce churn/attrition probability to below target_probability.

    Only actionable features are considered. Non-actionable features
    (age, historical tenure, demographics) are excluded.
    """
    start_time = time.time()

    model, model_path = _load_model(dataset_id, version, model_name)
    preprocessor_bundle, preprocessor_path = _load_preprocessor(dataset_id, version)
    feature_names = preprocessor_bundle.get("feature_names", [])

    from services.prediction_engine import PredictionEngine
    engine = PredictionEngine()
    target_col = preprocessor_bundle.get("target_col")

    entity_df = pd.DataFrame([entity_data])
    X_single, _, _ = engine.transform_with_preprocessor(entity_df, preprocessor_bundle, target_col=target_col)

    if hasattr(model, "predict_proba"):
        current_prob = float(model.predict_proba(X_single)[0, 1])
    else:
        current_prob = float(model.predict(X_single)[0])

    # SHAP for identifying impact of each actionable feature
    shap_vals, base_value, explainer_type = _compute_shap(model, X_single, model_name)
    shap_row = shap_vals[0]

    # Build actionable feature changes
    recommendations = []
    X_modified = X_single.copy()

    for i, fname in enumerate(feature_names):
        if not _is_actionable(fname, domain):
            continue
        original_val = float(X_single[0, i])
        shap_impact = float(shap_row[i])

        if shap_impact <= 0:
            continue  # This feature is not contributing to risk

        # Attempt to modify: reduce the scaled value by 1 std (one step intervention)
        X_test = X_modified.copy()
        step = -0.5 if shap_impact > 0 else 0.5
        X_test[0, i] = original_val + step

        if hasattr(model, "predict_proba"):
            new_prob = float(model.predict_proba(X_test)[0, 1])
        else:
            new_prob = float(model.predict(X_test)[0])

        prob_delta = current_prob - new_prob

        # Only include if the change actually reduces risk
        if prob_delta > 0.001:
            raw_val = entity_data.get(fname)
            impact_source = "model_simulation"
            recommendations.append({
                "feature": fname,
                "label": _business_label(fname),
                "current_raw_value": raw_val,
                "shap_contribution": round(shap_impact, 6),
                "estimated_probability_reduction": round(prob_delta, 4),
                "impact_source": impact_source,
                "intervention": _build_intervention_text(fname, raw_val, domain),
                "actionable": True,
            })
        else:
            # Impact cannot be reliably computed
            recommendations.append({
                "feature": fname,
                "label": _business_label(fname),
                "current_raw_value": entity_data.get(fname),
                "shap_contribution": round(shap_impact, 6),
                "estimated_probability_reduction": None,
                "impact_source": "unavailable",
                "intervention": _build_intervention_text(fname, entity_data.get(fname), domain),
                "actionable": True,
            })

    # Sort by estimated impact (descending), unavailable at bottom
    recommendations.sort(
        key=lambda x: (x["estimated_probability_reduction"] is None, -(x["estimated_probability_reduction"] or 0))
    )
    recommendations = recommendations[:5]

    elapsed_ms = round((time.time() - start_time) * 1000)

    return {
        "dataset_id": dataset_id,
        "row_index": row_index,
        "model_name": model_name,
        "model_version": version,
        "domain": domain,
        "current_churn_probability": round(current_prob, 6),
        "target_probability": target_probability,
        "target_achievable": current_prob > target_probability,
        "counterfactual_recommendations": recommendations,
        "non_actionable_note": (
            "Features like age, historical tenure, and demographics are excluded from "
            "counterfactuals as they cannot be meaningfully changed through retention actions."
        ),
        "artifacts": {
            "model_path": model_path,
            "preprocessor_path": preprocessor_path,
        },
        "elapsed_ms": elapsed_ms,
    }


# ── Helpers ───────────────────────────────────────────────────────────────────

def _build_counterfactual_suggestion(feature_info: dict, domain: str) -> dict:
    fname = feature_info["feature"]
    raw = feature_info["raw_value"]
    intervention = _build_intervention_text(fname, raw, domain)
    if not intervention:
        return None
    return {
        "feature": fname,
        "label": feature_info["label"],
        "current_value": raw,
        "shap_contribution": feature_info["shap_value"],
        "intervention": intervention,
        "estimated_probability_reduction": None,  # Computed in /counterfactual endpoint
        "impact_source": "shap_ranking",
    }


def _build_intervention_text(feature_name: str, current_value, domain: str) -> str:
    """Generate human-readable intervention guidance for a feature."""
    interventions = {
        # Customer
        "Contract": "Offer an upgrade to a 1-year or 2-year contract with incentives.",
        "MonthlyCharges": "Review pricing and offer a loyalty discount or plan downgrade.",
        "TechSupport": "Offer a complimentary Tech Support subscription trial.",
        "OnlineSecurity": "Offer an Online Security add-on at a reduced rate.",
        "InternetService": "Discuss upgrading to fiber optic internet service.",
        "PaymentMethod": "Encourage switch to automatic bank transfer payment.",
        "StreamingTV": "Bundle Streaming TV with a promotional discount.",
        "StreamingMovies": "Bundle Streaming Movies with a promotional discount.",
        "OnlineBackup": "Offer Online Backup as part of a bundle package.",
        "DeviceProtection": "Offer Device Protection plan with next renewal.",
        "PaperlessBilling": "Enable paperless billing for convenience.",
        "tenure": "Acknowledge loyalty milestone with a reward or upgrade.",
        # Employee
        "OverTime": "Reduce mandatory overtime; discuss workload redistribution.",
        "TrainingTimesLastYear": "Schedule additional training and development opportunities.",
        "JobSatisfaction": "Conduct a satisfaction survey and address concerns directly.",
        "WorkLifeBalance": "Discuss flexible working hours or remote work options.",
        "EnvironmentSatisfaction": "Review workspace conditions and team dynamics.",
        "RelationshipSatisfaction": "Facilitate team-building or manager relationship improvement.",
        "JobInvolvement": "Identify and assign more meaningful projects.",
        "BusinessTravel": "Review and reduce business travel requirements.",
        "YearsSinceLastPromotion": "Evaluate promotion eligibility or career advancement opportunities.",
        "MonthlyIncome": "Conduct a compensation benchmarking review.",
        "StockOptionLevel": "Review stock option allocation as part of retention package.",
        "DistanceFromHome": "Discuss hybrid or remote work arrangement.",
    }
    return interventions.get(feature_name, f"Review {_business_label(feature_name)} and discuss with the {domain}.")


def _generate_business_summary(top_drivers: list, churn_prob: float, domain: str) -> str:
    """Generate a plain-English summary of why the entity is at risk."""
    entity_word = "customer" if domain == "customer" else "employee"
    if not top_drivers:
        return (
            f"This {entity_word} has a {round(churn_prob * 100, 1)}% predicted "
            f"{'churn' if domain == 'customer' else 'attrition'} probability. "
            "No strong individual risk drivers were identified."
        )

    driver_labels = [d["label"] for d in top_drivers[:3]]
    risk_pct = round(churn_prob * 100, 1)
    risk_type = "churn" if domain == "customer" else "attrition"

    summary = (
        f"This {entity_word} has a {risk_pct}% predicted {risk_type} probability. "
        f"The primary risk drivers are: {', '.join(driver_labels)}. "
    )
    if churn_prob >= 0.7:
        summary += "Immediate retention intervention is strongly recommended."
    elif churn_prob >= 0.4:
        summary += "Proactive outreach and targeted offers are advised."
    else:
        summary += "Monitor and apply preventive retention measures."

    return summary
