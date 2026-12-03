from flask import Blueprint, request, jsonify
from services.prediction_engine import PredictionEngine
import os
from config import Config

prediction_bp = Blueprint('prediction', __name__)

@prediction_bp.route('/train', methods=['POST'])
def train():
    try:
        data = request.json or {}
        file_path = data.get('file_path')
        retention_type = data.get('retention_type', 'customer')
        dataset_id = data.get('dataset_id')
        version = int(data.get('version', 1))
        
        if not file_path or not os.path.exists(file_path):
            return jsonify({"success": False, "error": f"File not found: {file_path}"}), 400
        
        engine = PredictionEngine()
        result = engine.train(
            file_path=file_path,
            retention_type=retention_type,
            dataset_id=dataset_id,
            version=version
        )
        
        return jsonify({
            "success": True,
            "data": result
        })
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500

@prediction_bp.route('/predict', methods=['POST'])
def predict():
    try:
        data = request.json or {}
        file_path = data.get('file_path')
        model_path = data.get('model_path')
        model_name = data.get('model_name', 'XGBoost')
        retention_type = data.get('retention_type', 'customer')
        dataset_id = data.get('dataset_id')
        version = int(data.get('version', 1))
        
        if not file_path or not os.path.exists(file_path):
            return jsonify({"success": False, "error": f"File not found: {file_path}"}), 400
            
        engine = PredictionEngine()
        result = engine.predict(
            file_path=file_path,
            model_path=model_path,
            retention_type=retention_type,
            dataset_id=dataset_id,
            version=version,
            model_name=model_name
        )
        
        return jsonify({
            "success": True,
            "data": result
        })
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500
