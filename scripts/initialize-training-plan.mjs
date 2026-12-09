import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createTrainingPlanDatabase } from '../server/training-plan-handler.js';
import { initialTrainingPlan, validateTrainingPlan } from '../js/training-plan-model.js';
import { tasksConfigured } from '../server/task-database.js';

// Idempotent initialization: never replace a record that has already been saved.
try {
  if (process.env.DATA_MODE !== 'live' || !tasksConfigured()) throw new Error('CONFIGURATION_REQUIRED');
  const database = createTrainingPlanDatabase();
  const previous = await database.get();
  if (previous.record) {
    console.log('Shared 2027 training plan data already exists; preserved without changes.');
  } else {
    const record = validateTrainingPlan({...initialTrainingPlan(), revision:randomUUID(), updatedAt:new Date().toISOString()}, {remote:true});
    await database.put(record, previous.etag);
    const saved = (await database.get()).record;
    assert.deepEqual(saved, record);
    console.log('Initialized and read back the 2027 training plan with all 11 projects in shared Firebase storage.');
  }
} catch (error) {
  console.error('Shared 2027 training plan initialization failed:', error.code || 'TRAINING_PLAN_UNAVAILABLE');
  process.exitCode = 1;
}
