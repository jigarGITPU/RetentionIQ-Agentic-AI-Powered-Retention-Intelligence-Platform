from flask import Flask, jsonify
from flask_cors import CORS
from config import Config

from routes.schema_routes import schema_bp
from routes.healing_routes import healing_bp
from routes.model_selector_routes import model_selector_bp
from routes.drift_routes import drift_bp
from routes.analytics_routes import analytics_bp
from routes.feature_routes import feature_bp
from routes.segmentation_routes import segmentation_bp
from routes.prediction_routes import prediction_bp
from routes.risk_routes import risk_bp
from routes.evaluation_routes import evaluation_bp
from routes.explainability_routes import explainability_bp

def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)
    Config.init_app(app)

    CORS(app, resources={r"/api/*": {"origins": Config.CORS_ORIGINS}})

    @app.route('/health', methods=['GET'])
    def health_check():
        return jsonify({"status": "healthy", "service": "RetentionIQ ML Service"})

    app.register_blueprint(schema_bp, url_prefix='/api/schema')
    app.register_blueprint(healing_bp, url_prefix='/api/healing')
    app.register_blueprint(model_selector_bp, url_prefix='/api/model-selector')
    app.register_blueprint(drift_bp, url_prefix='/api/drift')
    app.register_blueprint(analytics_bp, url_prefix='/api/analytics')
    app.register_blueprint(feature_bp, url_prefix='/api/features')
    app.register_blueprint(segmentation_bp, url_prefix='/api/segmentation')
    app.register_blueprint(prediction_bp, url_prefix='/api/prediction')
    app.register_blueprint(risk_bp, url_prefix='/api/risk')
    app.register_blueprint(evaluation_bp, url_prefix='/api/evaluation')
    app.register_blueprint(explainability_bp, url_prefix='/api/explain')

    @app.errorhandler(Exception)
    def handle_exception(e):
        return jsonify({"success": False, "error": str(e)}), 500

    return app

if __name__ == '__main__':
    app = create_app()
    app.run(host='0.0.0.0', port=Config.PORT, debug=False)
