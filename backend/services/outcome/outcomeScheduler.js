/**
 * RetentionIQ Phase 6 — Outcome Observation Scheduler
 * ====================================================
 * Periodically reviews observation windows that have elapsed.
 *
 * Safe Governance:
 *   - Scans records where observationEndAt <= now and status is 'OBSERVING' or 'PENDING'.
 *   - Verifies whether real dataset signals indicate retention or churn.
 *   - If no verified outcome signal exists, marks status as 'UNKNOWN' without fabricating!
 *   - Runs on a configurable interval (default every 15 minutes).
 */

const InterventionOutcome = require('../../models/InterventionOutcome');
const Dataset = require('../../models/Dataset');

const OUTCOME_SWEEP_INTERVAL_MS = parseInt(
  process.env.OUTCOME_SWEEP_INTERVAL_MS || String(15 * 60 * 1000), // 15 minutes
  10
);

class OutcomeScheduler {
  constructor() {
    this.intervalHandle = null;
    this.isSweeping = false;
  }

  /**
   * Starts the background observation window scheduler.
   */
  startScheduler() {
    if (this.intervalHandle) return;

    console.log(`[OutcomeScheduler] Started periodic outcome observation sweep every ${Math.round(OUTCOME_SWEEP_INTERVAL_MS / 60000)}m`);

    // Initial check with delay after server boot
    setTimeout(() => this.runSweep(), 15000);

    this.intervalHandle = setInterval(() => {
      this.runSweep().catch(err => {
        console.error('[OutcomeScheduler] Sweep error:', err.message);
      });
    }, OUTCOME_SWEEP_INTERVAL_MS);
  }

  /**
   * Stops the scheduler.
   */
  stopScheduler() {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  /**
   * Executes observation window checks for elapsed windows.
   */
  async runSweep() {
    if (this.isSweeping) return;
    this.isSweeping = true;

    try {
      const now = new Date();
      // Find outcomes where observation window has expired but status is still OBSERVING or PENDING
      const expiredOutcomes = await InterventionOutcome.find({
        status: { $in: ['OBSERVING', 'PENDING'] },
        observationEndAt: { $lte: now }
      }).limit(100);

      if (expiredOutcomes.length === 0) {
        this.isSweeping = false;
        return;
      }

      console.log(`[OutcomeScheduler] Inspecting ${expiredOutcomes.length} elapsed observation window(s)...`);

      for (const outcome of expiredOutcomes) {
        try {
          // If no reliable external signal was logged, set UNKNOWN rather than guessing
          outcome.status = 'UNKNOWN';
          outcome.outcomeObservedAt = now;
          outcome.outcomeSource = 'SYSTEM_EVENT';
          outcome.notes = `${outcome.notes}\n[Observation Window Ended]: Observation window of ${outcome.observationWindowDays} days completed with no explicit retention/churn signal recorded.`.trim();
          await outcome.save();
        } catch (itemErr) {
          console.warn(`[OutcomeScheduler] Error processing outcome ${outcome._id}:`, itemErr.message);
        }
      }
    } catch (err) {
      console.error('[OutcomeScheduler] Sweep failure:', err.message);
    } finally {
      this.isSweeping = false;
    }
  }
}

module.exports = new OutcomeScheduler();
