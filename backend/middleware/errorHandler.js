/**
 * Production-hardened error handler middleware.
 *
 * - Suppresses stack traces in production responses
 * - Uses structured server-side logging with correlation IDs
 * - Normalizes all known error types to consistent JSON responses
 * - Never leaks internal paths, PII, or secrets
 */
const errorHandler = (err, req, res, next) => {
  const isProduction = process.env.NODE_ENV === 'production';
  const requestId = req.headers['x-request-id'] || `req-${Date.now()}`;

  // Always log full error server-side (never in response)
  const logPayload = {
    requestId,
    method: req.method,
    url: req.originalUrl,
    statusCode: err.statusCode || err.status || 500,
    name: err.name,
    message: err.message,
    ...(isProduction ? {} : { stack: err.stack })
  };
  console.error('[ErrorHandler]', JSON.stringify(logPayload));

  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Server Error';
  let errors = null;

  // Mongoose bad ObjectId
  if (err.name === 'CastError') {
    statusCode = 404;
    message = 'Resource not found';
    errors = null;
  }

  // Mongoose duplicate key
  if (err.code === 11000) {
    statusCode = 409;
    message = 'Duplicate field value entered';
    errors = null;
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    statusCode = 422;
    message = 'Validation failed';
    errors = Object.values(err.errors).map(val => ({
      field: val.path,
      message: val.message
    }));
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid authentication token';
    errors = null;
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Authentication token expired';
    errors = null;
  }

  // Multer file errors
  if (err.name === 'MulterError' ||
      (err.message && (
        err.message.includes('files are allowed') ||
        err.message.includes('Invalid or unsafe filename') ||
        err.message.includes('Unsupported image MIME type')
      ))) {
    statusCode = 400;
    message = err.message || 'Invalid file upload request';
    errors = null;
  }

  if (err.code === 'LIMIT_FILE_SIZE') {
    statusCode = 413;
    message = 'File too large';
    errors = null;
  }

  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    statusCode = 400;
    message = 'Unexpected file field';
    errors = null;
  }

  // Axios/upstream service errors — never expose internal URLs
  if (err.message && err.message.startsWith('ML Service unavailable')) {
    statusCode = 503;
    message = 'ML processing service temporarily unavailable. Please try again.';
    errors = null;
  }

  if (err.message && err.message.startsWith('ML Service error')) {
    statusCode = 502;
    message = 'ML processing service returned an error. Please try again.';
    errors = null;
  }

  // Generic server error — never leak stack traces or internal messages in production
  if (statusCode === 500 && isProduction) {
    message = 'An unexpected error occurred. Please try again or contact support.';
    errors = null;
  }

  res.status(statusCode).json({
    success: false,
    requestId,
    message,
    ...(errors ? { errors } : {})
  });
};

module.exports = errorHandler;
