/**
 * RetentionIQ Phase 7 — Optimization Worker
 * ===========================================
 * Background queue consumer for intelligence and optimization background tasks.
 *
 * Queue:
 *   - optimization-jobs: Periodic strategy analysis scans, drift checks, and experiment refreshes.
 *
 * Resilient Architecture:
 *   - Leverages BullMQ + Redis when available.
 *   - Seamlessly falls back to in-process execution if Redis is offline.
 */

const { Queue, Worker } = require('bullmq');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = parseInt(process.env.REDIS_PORT || '6379', 10);
const REDIS_PASSWORD = process.env.REDIS_PASSWORD || undefined;

let optimizationQueue = null;
let optimizationWorkerInstance = null;
let isRedisReady = false;

const connection = {
  host: REDIS_HOST,
  port: REDIS_PORT,
  password: REDIS_PASSWORD,
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  retryStrategy: () => null,
  reconnectOnError: () => false,
  lazyConnect: true,
};

/**
 * Initialize Optimization Queue
 */
async function initOptimizationQueue() {
  try {
    const ioredis = require('ioredis');
    const client = new ioredis.default({
      ...connection,
      connectTimeout: 2000,
    });

    client.on('error', () => {});

    await Promise.race([
      client.connect(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Connection timeout')), 2000)
      ),
    ]);

    await client.ping();
    client.disconnect();

    optimizationQueue = new Queue('optimization-jobs', {
      connection,
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 3000 },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 50 },
      },
    });

    optimizationQueue.on('error', () => {});
    isRedisReady = true;
    console.log('[OptimizationQueue] BullMQ optimization-jobs connected to Redis successfully.');
  } catch (err) {
    isRedisReady = false;
    optimizationQueue = null;
    console.log('[OptimizationQueue] Redis offline. In-process background fallback active for optimization jobs.');
  }
}

/**
 * Process job execution logic
 */
async function processJob(jobName, jobData) {
  const optimizationService = require('./optimizationService');
  const experimentService = require('./experimentService');
  const driftMonitoringService = require('./driftMonitoringService');

  if (jobName === 'scan-optimization') {
    return await optimizationService.scanAndGenerateSuggestions(jobData.organizationId, jobData.domain);
  } else if (jobName === 'refresh-experiment') {
    return await experimentService.refreshExperimentMetrics(jobData.experimentId);
  } else if (jobName === 'check-drift') {
    return await driftMonitoringService.generateDriftSuggestionIfDetected(jobData.datasetId, jobData.organizationId);
  }
}

/**
 * Enqueue an optimization job for background processing
 */
async function enqueueOptimizationJob(jobName, jobData) {
  if (isRedisReady && optimizationQueue) {
    try {
      const job = await optimizationQueue.add(jobName, jobData, {
        jobId: `opt-${jobName}-${Date.now()}`,
      });
      return { jobId: job.id, mode: 'queue' };
    } catch (err) {
      console.warn(`[OptimizationQueue] Failed to enqueue job (${err.message}). Falling back to sync.`);
    }
  }

  // Synchronous in-process fallback
  setImmediate(() => {
    processJob(jobName, jobData).catch((err) => {
      console.error(`[OptimizationWorker:Sync] Error running ${jobName}:`, err.message);
    });
  });

  return { jobId: `sync-opt-${jobName}-${Date.now()}`, mode: 'sync' };
}

/**
 * Start the optimization worker
 */
function startOptimizationWorker() {
  if (!isRedisReady) return null;
  if (optimizationWorkerInstance) return optimizationWorkerInstance;

  optimizationWorkerInstance = new Worker(
    'optimization-jobs',
    async (job) => {
      console.log(`[OptimizationWorker] Processing job ${job.id} (${job.name})`);
      await processJob(job.name, job.data);
    },
    {
      connection,
      concurrency: 2,
    }
  );

  optimizationWorkerInstance.on('error', () => {});
  optimizationWorkerInstance.on('completed', (job) => {
    console.log(`[OptimizationWorker] Job ${job.id} completed.`);
  });
  optimizationWorkerInstance.on('failed', (job, err) => {
    console.error(`[OptimizationWorker] Job ${job?.id} failed:`, err.message);
  });

  return optimizationWorkerInstance;
}

module.exports = {
  initOptimizationQueue,
  enqueueOptimizationJob,
  startOptimizationWorker,
  isOptimizationQueueReady: () => isRedisReady,
};
