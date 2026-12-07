import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSeedInstructorDatabase } from '../server/seed-instructors-handler.js';
import { initialSeedRecord, validateSeedRecord } from '../js/seed-instructors-model.js';
import { tasksConfigured } from '../server/task-database.js';

// Idempotent initialization: never replace a record that has already been saved.
try {
  if (process.env.DATA_MODE !== 'live' || !tasksConfigured()) throw new Error('CONFIGURATION_REQUIRED');
  const database = createSeedInstructorDatabase();
  const previous = await database.get();
  if (previous.record) {
    console.log('Shared seed instructor data already exists; preserved without changes.');
  } else {
    const record = validateSeedRecord({...initialSeedRecord(), revision:randomUUID(), updatedAt:new Date().toISOString()}, {remote:true});
    await database.put(record, previous.etag);
    const saved = (await database.get()).record;
    assert.deepEqual(saved, record);
    console.log('Initialized and read back all six departments, six numeric fields and notes in shared Firebase storage.');
  }
} catch (error) {
  console.error('Shared seed instructor initialization failed:', error.code || 'SEED_UNAVAILABLE');
  process.exitCode = 1;
}
