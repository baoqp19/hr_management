
// Public UI settings only. Never put secrets or spreadsheet credentials here.
export const appConfig = Object.freeze({
  locale: 'zh-CN',
  timeZone: 'Asia/Ho_Chi_Minh',
  syncIntervalMs: 60_000,
  retryMaxMs: 5 * 60_000,
  staleAfterMs: 2 * 60_000,
  requestTimeoutMs: 20_000,
});

