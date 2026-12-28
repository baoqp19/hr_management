import { workHandler } from '../server/work-items.js';
import { talentBoard } from '../server/talent.js';
const work = workHandler();
const talent = workHandler({boardConfig:talentBoard});
export default function handler(req,res) {
  const section = new URL(req.url,'http://localhost').searchParams.get('section');
  return (section === 'talent' ? talent : work)(req,res);
}
