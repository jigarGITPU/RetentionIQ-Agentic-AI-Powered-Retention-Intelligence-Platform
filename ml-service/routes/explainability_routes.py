"""
RetentionIQ Phase 2 — Explainability Routes
============================================
Flask blueprint exposing SHAP/LIME explanation endpoints.

Endpoints:
  POST /api/explain/entity         — Single entity SHAP explanation
  POST /api/explain/batch          — Batch SHAP global importance
  POST /api/explain/counterfactual — Counterfactual recommendations
"""

import logging
from flask import Blueprint, request, jsonify
from services.explainability_engine import explain_entity, explain_batch, explain_counterfactual

logger = logging.getLogger(__name__)

explainability_bp = Blueprint("explainability", __name__)


def _validate_required(data: dict, *fields):
    missing = [f for f in fields if not data.get(f) and data.get(f) != 0]
    return missing


@explainability_bp.route("/entity", methods=["POST"])
def explain_entity_endpoint():
    """
    Explain a single entity's risk prediction using SHAP.

    Request body:
    {
      "dataset_id": "abc123",
      "row_index": 42,
      "entity_data": { "Contract": "Month-to-month", "MonthlyCharges": 75.5, ... },
      "model_name": "Random Forest",
      "version": 1,
      "domain": "customer",
      "use_lime_fallback": false
    }
    """
    try:
        data = request.get_json(force=True)
        if not data:
            return jsonify({"success": False, "error": "Request body is required"}), 400

        missing = _validate_required(data, "dataset_id", "entity_data", "model_name")
        if missing:
            return jsonify({"success": False, "error": f"Missing required fields: {missing}"}), 400

        result = explain_entity(
            dataset_id=data["dataset_id"],
            row_index=int(data.get("row_index", 0)),
            entity_data=data["entity_data"],
            model_name=data["model_name"],
            version=int(data.get("version", 1)),
            domain=data.get("domain", "customer"),
            use_lime_fallback=bool(data.get("use_lime_fallback", False)),
        )
        return jsonify({"success": True, "data": result})

    except FileNotFoundError as e:
        logger.warning("[Explain Entity] Artifact not found: %s", str(e))
        return jsonify({"success": False, "error": str(e), "code": "ARTIFACT_NOT_FOUND"}), 404
    except ImportError as e:
        logger.error("[Explain Entity] Missing library: %s", str(e))
        return jsonify({"success": False, "error": str(e), "code": "LIBRARY_MISSING"}), 500
    except Exception as e:
        logger.exception("[Explain Entity] Unexpected error")
        return jsonify({"success": False, "error": str(e)}), 500


@explainability_bp.route("/batch", methods=["POST"])
def explain_batch_endpoint():
    """
    Compute global SHAP importance across a batch of entities.

    Request body:
    {
      "dataset_id": "abc123",
      "row_indices": [0, 1, 2, ...],
      "entities_data": [ {feature: value, ...}, ... ],
      "model_name": "XGBoost",
      "version": 1,
      "domain": "customer"
    }
    """
    try:
        data = request.get_json(force=True)
        if not data:
            return jsonify({"success": False, "error": "Request body is required"}), 400

        missing = _validate_required(data, "dataset_id", "entities_data", "model_name")
        if missing:
            return jsonify({"success": False, "error": f"Missing required fields: {missing}"}), 400

        entities_data = data["entities_data"]
        if not isinstance(entities_data, list) or len(entities_data) == 0:
            return jsonify({"success": False, "error": "entities_data must be a non-empty list"}), 400

        row_indices = data.get("row_indices", list(range(len(entities_data))))

        result = explain_batch(
            dataset_id=data["dataset_id"],
            row_indices=row_indices,
            entities_data=entities_data,
            model_name=data["model_name"],
            version=int(data.get("version", 1)),
            domain=data.get("domain", "customer"),
        )
        return jsonify({"success": True, "data": result})

    except FileNotFoundError as e:
        logger.warning("[Explain Batch] Artifact not found: %s", str(e))
        return jsonify({"success": False, "error": str(e), "code": "ARTIFACT_NOT_FOUND"}), 404
    except Exception as e:
        logger.exception("[Explain Batch] Unexpected error")
        return jsonify({"success": False, "error": str(e)}), 500


@explainability_bp.route("/counterfactual", methods=["POST"])
def explain_counterfactual_endpoint():
    """
    Generate actionable counterfactual recommendations.

    Request body:
    {
      "dataset_id": "abc123",
      "row_index": 42,
      "entity_data": { "Contract": "Month-to-month", ... },
      "model_name": "Random Forest",
      "version": 1,
      "domain": "customer",
      "target_probability": 0.3
    }
    """
    try:
        data = request.get_json(force=True)
        if not data:
            return jsonify({"success": False, "error": "Request body is required"}), 400

        missing = _validate_required(data, "dataset_id", "entity_data", "model_name")
        if missing:
            return jsonify({"success": False, "error": f"Missing required fields: {missing}"}), 400

        result = explain_counterfactual(
            dataset_id=data["dataset_id"],
            row_index=int(data.get("row_index", 0)),
            entity_data=data["entity_data"],
            model_name=data["model_name"],
            version=int(data.get("version", 1)),
            domain=data.get("domain", "customer"),
            target_probability=float(data.get("target_probability", 0.3)),
        )
        return jsonify({"success": True, "data": result})

    except FileNotFoundError as e:
        logger.warning("[Counterfactual] Artifact not found: %s", str(e))
        return jsonify({"success": False, "error": str(e), "code": "ARTIFACT_NOT_FOUND"}), 404
    except Exception as e:
        logger.exception("[Counterfactual] Unexpected error")
        return jsonify({"success": False, "error": str(e)}), 500
