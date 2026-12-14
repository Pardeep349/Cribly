import { INITIAL_STOCKS } from '../data/initialStocks';

async function readApi(path) {
  const response = await fetch(path, { headers: { Accept: 'application/json' } });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || `Market data request failed (${response.status}).`);
  return data;
}

export async function fetchMarketStocks() {
  const payload = await readApi('/api/market/quotes');
  const metadata = new Map(INITIAL_STOCKS.map((stock) => [stock.symbol, stock]));
  const stocks = (payload.stocks || []).map((item) => ({
    ...(metadata.get(item.symbol) || {}),
    ...item,
    name: item.name || metadata.get(item.symbol)?.name || item.symbol,
    price: Number(item.price),
    change: Number(item.change || 0),
  }));
  return { stocks, source: payload.source || 'demo', message: payload.message || 'Market prices loaded.' };
}

/**
 * Yahoo Finance chart endpoint is public and does not require the Finnhub
 * secret. Finnhub API credentials are now server-side only.
 */
export async function fetchStockCandles(symbol, timeframe = '5D') {
  const payload = await readApi(`/api/market/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`);
  if (!Array.isArray(payload.candles) || payload.candles.length === 0) {
    throw new Error('No historical chart data is available for this stock.');
  }
  return payload.candles;
}

export async function fetchMarketNews(stocks = []) {
  const symbols = stocks.map((stock) => stock.symbol).filter(Boolean).join(',');
  return readApi(`/api/market/news${symbols ? `?symbols=${encodeURIComponent(symbols)}` : ''}`);
}
