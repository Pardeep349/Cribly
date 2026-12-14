import { apiDelete, apiGet, apiPost } from './httpApi';

export function getAccountBootstrap() { return apiGet('/api/account/bootstrap'); }
export function addWatchlistSymbol(symbol) { return apiPost('/api/watchlist', { symbol }); }
export function removeWatchlistSymbol(symbol) { return apiDelete('/api/watchlist', { symbol }); }
export function recordWalletTransaction({ mode, amount }) {
  return apiPost('/api/wallet/transaction', { mode, amount });
}
export function submitTrade({ symbol, type, qty }) {
  return apiPost('/api/trades', { symbol, type, qty });
}
