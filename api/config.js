import { accessConfigured } from '../server/auth.js';
import { tasksConfigured } from '../server/task-database.js';
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ code: 'METHOD_NOT_ALLOWED' }); }
  const mode = process.env.DATA_MODE || 'demo';
  if (!['demo', 'live'].includes(mode)) return res.status(503).json({ code: 'INVALID_DATA_MODE' });
  return res.status(200).json({ mode, authMethod: 'pin', pinLength: accessConfigured() ? process.env.ACCESS_PIN.length : 6, accessConfigured: mode === 'demo' || accessConfigured(), tasksConfigured: mode === 'live' && tasksConfigured() });
}
