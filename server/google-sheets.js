import { GoogleAuth } from 'google-auth-library';
import { HttpError } from './auth.js';
import { manpowerSheetId } from '../config/sheets.config.js';
let clientPromise;
let clientIdentity;
export async function readSheet(config, env = process.env) {
  // Only the shared manpower tab supports anonymous, read-only export.
  if (config.dlCrosstab && config.spreadsheetId === manpowerSheetId &&
      config.sheetName === '人力' && config.range === 'A1:ZZ2000' &&
      !env.GOOGLE_SERVICE_ACCOUNT_EMAIL && !env.GOOGLE_PRIVATE_KEY) {
    const { readManpowerSheet } = await import('./manpower-sheet.js');
    return readManpowerSheet();
  }
  if (!env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !env.GOOGLE_PRIVATE_KEY || !config.spreadsheetId) throw new HttpError(503, 'SHEETS_NOT_CONFIGURED');
  const identity = `${env.GOOGLE_SERVICE_ACCOUNT_EMAIL}:${env.GOOGLE_PRIVATE_KEY}`;
  if (!clientPromise || clientIdentity !== identity) {
    clientIdentity = identity;
    clientPromise = new GoogleAuth({
      credentials: { client_email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL, private_key: env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n') },
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
    }).getClient().catch(error => { clientPromise = null; throw error; });
  }
  const client = await clientPromise;
  const range = `'${config.sheetName.replace(/'/g, "''")}'!${config.range}`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.spreadsheetId)}/values/${encodeURIComponent(range)}`;
  const result = await client.request({ url, method: 'GET', params: { valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' }, timeout: 15000, retry: false });
  return result.data.values || [];
}
