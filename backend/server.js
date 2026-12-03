require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const errorHandler = require('./middleware/errorHandler');
const { uploadPath } = require('./middleware/upload');

// ── Startup validation ──────────────────────────────────────────────────────
const REQUIRED_ENV = ['MONGODB_URI', 'JWT_SECRET'];
const missing = REQUIRED_ENV.filter(k => !process.env[k]);
if (missing.length > 0) {
  console.error(`[Server] FATAL: Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

connectDB();

// ── Worker / Scheduler initialization ──────────────────────────────────────
const { initQueue, startPipelineWorker } = require('./services/queue/queueService');
const { initAutomationQueue, startAutomationWorker } = require('./services/automation/automationWorker');
const { scheduler } = require('./services/automation/scheduler');
const { initOutcomeQueue, startOutcomeWorker } = require('./services/outcome/outcomeWorker');
const outcomeScheduler = require('./services/outcome/outcomeScheduler');
const { initOptimizationQueue, startOptimizationWorker } = require('./services/intelligence/optimizationWorker');
const { startIntelligenceScheduler } = require('./services/intelligence/intelligenceScheduler');

initQueue().then(() => {
  startPipelineWorker();
}).catch(err => {
  console.warn('[Server] Queue initialization fallback:', err.message);
});

initAutomationQueue().then(() => {
  startAutomationWorker();
  scheduler.startScheduler();
}).catch(err => {
  console.warn('[Server] Automation queue initialization fallback:', err.message);
});

initOutcomeQueue().then(() => {
  startOutcomeWorker();
  outcomeScheduler.startScheduler();
}).catch(err => {
  console.warn('[Server] Outcome queue initialization fallback:', err.message);
});

initOptimizationQueue().then(() => {
  startOptimizationWorker();
  startIntelligenceScheduler();
}).catch(err => {
  console.warn('[Server] Optimization queue initialization fallback:', err.message);
});

// ── Express app ─────────────────────────────────────────────────────────────
const app = express();

const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

// Body parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

// Structured request logging
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

// Security headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"]
    }
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  xssFilter: true,
  noSniff: true,
  hidePoweredBy: true
}));
app.use(helmet.crossOriginResourcePolicy({ policy: 'cross-origin' }));

// CORS — explicit origin allowlist
app.use(cors({
  origin: (origin, cb) => {
    // Allow no-origin requests (curl/Postman) only in dev/test
    if (!origin && process.env.NODE_ENV !== 'production') return cb(null, true);
    if (!origin) return cb(new Error('CORS: No-origin requests not allowed in production'));
    if (allowedOrigins.includes(origin)) return cb(null, true);
    return cb(new Error(`CORS: Origin ${origin} not allowed`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID']
}));

// Request ID injection
app.use((req, res, next) => {
  req.headers['x-request-id'] = req.headers['x-request-id'] || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  res.setHeader('X-Request-ID', req.headers['x-request-id']);
  next();
});

// Static uploads (not user-executable files)
app.use('/uploads', express.static(uploadPath, {
  dotfiles: 'deny',
  etag: true,
  maxAge: '1h',
  setHeaders: (res) => {
    // Prevent browser execution of uploaded files
    res.setHeader('Content-Disposition', 'attachment');
    res.setHeader('X-Content-Type-Options', 'nosniff');
  }
}));

// ── Health / Readiness endpoints ────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.status(200).json({ success: true, status: 'healthy', timestamp: new Date().toISOString() });
});

app.get('/api/health/ready', async (req, res) => {
  const checks = {
    api: 'healthy',
    database: 'unknown',
    mlService: 'unknown'
  };
  let isReady = true;

  // Check MongoDB connection
  try {
    const dbState = mongoose.connection.readyState;
    checks.database = dbState === 1 ? 'healthy' : 'unhealthy';
    if (dbState !== 1) isReady = false;
  } catch {
    checks.database = 'unhealthy';
    isReady = false;
  }

  // Check ML service
  try {
    const { checkMLServiceHealth } = require('./services/ml/mlServiceClient');
    const mlHealth = await checkMLServiceHealth();
    const isMLHealthy = mlHealth.status === 'healthy' || mlHealth.available === true;
    checks.mlService = isMLHealthy ? 'healthy' : 'unhealthy';
  } catch {
    checks.mlService = 'unhealthy';
  }

  res.status(isReady ? 200 : 503).json({
    success: isReady,
    status: isReady ? 'ready' : 'not_ready',
    checks,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/health/live', (req, res) => {
  res.status(200).json({ success: true, status: 'alive', timestamp: new Date().toISOString() });
});

// ── API Routes (Phases 1-7) ─────────────────────────────────────────────────
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/datasets', require('./routes/datasetRoutes'));
app.use('/api/validation', require('./routes/validationRoutes'));
app.use('/api/cleaning', require('./routes/cleaningRoutes'));
app.use('/api/missing-values', require('./routes/missingValueRoutes'));
app.use('/api/duplicates', require('./routes/duplicateRoutes'));
app.use('/api/statistics', require('./routes/statisticsRoutes'));
app.use('/api/readiness', require('./routes/readinessRoutes'));
app.use('/api/dashboard', require('./routes/dashboardRoutes'));

// Phase 3: AI Intelligence Routes
app.use('/api/schema', require('./routes/schemaRoutes'));
app.use('/api/healing', require('./routes/healingRoutes'));
app.use('/api/model-selector', require('./routes/modelSelectorRoutes'));
app.use('/api/drift', require('./routes/driftRoutes'));

// Phase 4: Machine Learning Routes
app.use('/api/analytics', require('./routes/analyticsRoutes'));
app.use('/api/features', require('./routes/featureRoutes'));
app.use('/api/segmentation', require('./routes/segmentationRoutes'));
app.use('/api/prediction', require('./routes/predictionRoutes'));
app.use('/api/risk', require('./routes/riskRoutes'));
app.use('/api/evaluation', require('./routes/evaluationRoutes'));

// Phase 5: Retention Action Layer
app.use('/api/retention', require('./routes/retentionRoutes'));

// Phase 2: Explainable AI (XAI) Routes
app.use('/api/xai', require('./routes/xaiRoutes'));

// Phase 3: Human Approval Governance Routes
app.use('/api/approvals', require('./routes/approvalRoutes'));

// Phase 4: Controlled Agentic AI Routes
app.use('/api/agent', require('./routes/agentRoutes'));

// Phase 5: Background Automation & Event Trigger Routes
app.use('/api/automation', require('./routes/automationRoutes'));

// Phase 6: Outcomes, ROI & Feedback Intelligence Routes
app.use('/api/outcomes', require('./routes/outcomeRoutes'));

// Phase 7: Advanced Retention Intelligence & Controlled Optimization
app.use('/api/intelligence', require('./routes/intelligenceRoutes'));

// Agent Customer Outreach — Controlled Outreach with Admin Review
app.use('/api/outreach', require('./routes/outreachRoutes'));

// 404 handler — must be after all routes
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found', path: req.originalUrl });
});

// Error handler — must be last
app.use(errorHandler);

// ── Server startup ──────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
let server;
if (process.env.NODE_ENV !== 'test') {
  server = app.listen(PORT, () => {
    console.log(`[Server] RetentionIQ API running on port ${PORT} [${process.env.NODE_ENV || 'development'}]`);
  });
}

// ── Graceful shutdown ───────────────────────────────────────────────────────
const shutdown = async (signal) => {
  console.log(`[Server] ${signal} received — starting graceful shutdown`);

  const closeDb = async () => {
    try {
      await mongoose.connection.close();
      console.log('[Server] MongoDB connection closed');
    } catch (err) {
      console.error('[Server] Error closing MongoDB connection:', err.message);
    }
    console.log('[Server] Graceful shutdown complete');
    process.exit(0);
  };

  if (server) {
    server.close(closeDb);
  } else {
    await closeDb();
  }

  // Force shutdown after 15 seconds
  setTimeout(() => {
    console.error('[Server] Forced shutdown after timeout');
    process.exit(1);
  }, 15000);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('[Server] Unhandled promise rejection:', reason);
  // Don't crash — log and continue
});
process.on('uncaughtException', (err) => {
  console.error('[Server] Uncaught exception:', err.message);
  shutdown('uncaughtException');
});

module.exports = app;
