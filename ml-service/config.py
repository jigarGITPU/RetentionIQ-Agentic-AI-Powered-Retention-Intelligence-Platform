import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

class Config:
    PORT = int(os.environ.get('PORT', 5001))
    ML_MODELS_DIR = os.environ.get('ML_MODELS_DIR', os.path.join(BASE_DIR, 'backend', 'ml-models'))
    UPLOAD_DIR = os.environ.get('UPLOAD_DIR', os.path.join(BASE_DIR, 'backend', 'uploads'))
    CORS_ORIGINS = ['http://localhost:5173', 'http://localhost:5000']
    
    @staticmethod
    def init_app(app):
        os.makedirs(Config.ML_MODELS_DIR, exist_ok=True)
        os.makedirs(Config.UPLOAD_DIR, exist_ok=True)
