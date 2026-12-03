/**
 * RetentionIQ Demo Outcome Seeder
 * Populates realistic retention outcomes and ROI metrics for Demo1 dataset.
 * Run: node backend/seedOutcomes.js
 */

const mongoose = require('mongoose');
require('dotenv').config({ path: './backend/.env' });

async function seed() {
  try {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/retentioniq';
    await mongoose.connect(mongoUri);
    console.log('Connected to MongoDB');

    const Dataset = require('./models/Dataset');
    const User = require('./models/User');
    const RetentionAction = require('./models/RetentionAction');
    const InterventionOutcome = require('./models/InterventionOutcome');

    // Find active dataset
    let dataset = await Dataset.findOne({ name: /Demo1/i, isActive: true }) || await Dataset.findOne({ isActive: true });
    if (!dataset) {
      console.log('No dataset found to attach outcomes to.');
      process.exit(1);
    }

    const domain = dataset.retentionType || 'customer';
    const admin = await User.findOne({ role: 'admin' }) || await User.findOne();
    const orgId = admin?.organizationId || 'default_org';

    // Clear old demo outcomes for this dataset to avoid duplicates
    await InterventionOutcome.deleteMany({ datasetId: dataset._id });
    await RetentionAction.deleteMany({ datasetId: dataset._id, notes: /Demo Outcome/ });

    console.log(`Seeding outcomes for Dataset: ${dataset.name} (${dataset._id}) [Domain: ${domain}, Org: ${orgId}]`);

    const demoInterventions = [
      { entityId: '1', actionType: 'discount_offered', cost: 45, realized: 620, status: 'SUCCESS', retained: true, notes: 'Offered 15% loyalty discount — customer renewed for 12 months' },
      { entityId: '2', actionType: 'plan_adjustment', cost: 30, realized: 850, status: 'SUCCESS', retained: true, notes: 'Migrated from month-to-month to annual plan with priority support' },
      { entityId: '3', actionType: 'contacted', cost: 25, realized: 540, status: 'SUCCESS', retained: true, notes: 'Account manager call resolved onboarding bottleneck' },
      { entityId: '4', actionType: 'discount_offered', cost: 50, realized: 0, status: 'CHURNED', retained: false, notes: 'Competitor pricing match was declined — account cancelled' },
      { entityId: '5', actionType: 'product_education', cost: 20, realized: 710, status: 'SUCCESS', retained: true, notes: 'Completed specialized product walkthrough — activity surged' },
      { entityId: '6', actionType: 'loyalty_reward', cost: 40, realized: 490, status: 'SUCCESS', retained: true, notes: 'Applied retention credit — customer accepted 6-month extension' },
      { entityId: '7', actionType: 'renewal_sent', cost: 35, realized: 920, status: 'SUCCESS', retained: true, notes: 'Annual renewal incentive secured contract through 2027' },
      { entityId: '8', actionType: 'contacted', cost: 25, realized: 0, status: 'CHURNED', retained: false, notes: 'Customer relocated — service terminated' },
      { entityId: '9', actionType: 'discount_offered', cost: 45, realized: 580, status: 'SUCCESS', retained: true, notes: 'Targeted loyalty bundle accepted' },
      { entityId: '10', actionType: 'renewal_sent', cost: 30, realized: 760, status: 'SUCCESS', retained: true, notes: 'Proactive renewal discount accepted' },
      { entityId: '11', actionType: 'support_escalation', cost: 15, realized: 630, status: 'SUCCESS', retained: true, notes: 'Resolved billing discrepancy promptly' },
      { entityId: '12', actionType: 'contacted', cost: 25, realized: 510, status: 'SUCCESS', retained: true, notes: 'Executive outreach confirmed satisfaction' }
    ];

    let totalCost = 0;
    let totalRevenue = 0;
    let retainedCount = 0;

    for (const item of demoInterventions) {
      // Create action
      const action = await RetentionAction.create({
        datasetId: dataset._id,
        userId: admin._id,
        domain: domain,
        entityId: item.entityId,
        riskScore: Math.floor(Math.random() * 25 + 70),
        riskTier: 'high',
        recommendation: item.notes,
        actionType: item.actionType,
        status: 'executed',
        notes: `Demo Outcome: ${item.notes}`,
        executedAt: new Date(Date.now() - Math.floor(Math.random() * 30 + 5) * 86400000)
      });

      const roi = item.cost > 0 ? Math.round(((item.realized - item.cost) / item.cost) * 100) : 0;

      // Create outcome
      await InterventionOutcome.create({
        organizationId: orgId,
        datasetId: dataset._id,
        entityId: item.entityId,
        retentionType: domain,
        retentionActionId: action._id,
        status: item.status,
        outcomeType: item.retained ? 'ACTIVE_RETAINED' : 'CHURNED',
        retained: item.retained,
        churned: !item.retained,
        interventionCost: item.cost,
        costSource: 'ACTUAL',
        customerValue: item.realized > 0 ? item.realized : 500,
        annualValue: item.realized > 0 ? item.realized : 500,
        protectedValueEstimate: item.retained ? Math.round(item.realized * 0.8) : 0,
        realizedRevenue: item.realized,
        realizedValue: item.realized,
        currency: 'USD',
        roi: roi,
        roiType: 'REALIZED_ROI',
        isEstimated: false,
        valueBasis: String(item.realized),
        costBasis: String(item.cost),
        calculatedAt: new Date(),
        outcomeSource: 'MANUAL',
        notes: item.notes,
        createdBy: admin._id,
        actionExecutedAt: action.executedAt,
        observationStartAt: action.executedAt,
        observationEndAt: new Date(),
        outcomeObservedAt: new Date()
      });

      totalCost += item.cost;
      totalRevenue += item.realized;
      if (item.retained) retainedCount++;
    }

    console.log('\n✅ Demo Outcomes Successfully Seeded:');
    console.log(`  Total Interventions: ${demoInterventions.length}`);
    console.log(`  Retained:             ${retainedCount} / ${demoInterventions.length} (${Math.round((retainedCount/demoInterventions.length)*100)}%)`);
    console.log(`  Lost / Churned:       ${demoInterventions.length - retainedCount}`);
    console.log(`  Total Investment:     $${totalCost}`);
    console.log(`  Realized Revenue:     $${totalRevenue}`);
    console.log(`  Overall Net ROI:      +${Math.round(((totalRevenue - totalCost)/totalCost)*100)}%`);

    await mongoose.disconnect();
    console.log('\nDone! Refresh the Outcomes & ROI page.');
  } catch (err) {
    console.error('Seed failed:', err);
    process.exit(1);
  }
}

seed();
