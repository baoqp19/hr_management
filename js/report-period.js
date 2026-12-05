import {dlWeek} from './dl-weekly-data.js';
import {dateOffset,today} from './utils.js';

export function defaultReportWeek(asOf=today()) {
  const saturday=new Date(`${asOf}T12:00:00Z`).getUTCDay()===6;
  return dlWeek(saturday ? dateOffset(-1,asOf) : asOf);
}
