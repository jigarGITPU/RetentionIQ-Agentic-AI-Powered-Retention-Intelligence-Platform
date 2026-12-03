/**
 * RetentionIQ Phase 7 — Intelligence Scheduler
 * ===============================================
 * Periodically triggers intelligence scans and drift evaluations.
 */

const { enqueueOptimizationJob } = require('./optimizationWorker');

let schedulerTimer = null;

function startIntelligenceScheduler(intervalMs = 600000) { // Default every 10 mins
  if (schedulerTimer) return;

  console.log(`[IntelligenceScheduler] Started periodic intelligence scheduler (interval: ${intervalMs}ms).`);
  schedulerTimer = setInterval(async () => {
    try {
      await enqueueOptimizationJob('scan-optimization', {
        organizationId: 'default_org',
        domain: null
      });
    } catch (err) {
      console.warn('[IntelligenceScheduler] Periodic scan failed:', err.message);
    }
  }, intervalMs);
}

function stopIntelligenceScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
    console.log('[IntelligenceScheduler] Stopped periodic intelligence scheduler.');
  }
}

module.exports = {
  startIntelligenceScheduler,
  stopIntelligenceScheduler,
};
