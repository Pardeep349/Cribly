import { useCallback, useEffect, useReducer, useState } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import './App.css';

import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';
import TickerBar from './components/TickerBar';
import { CurrencyProvider } from './components/CurrencyContext';

import Dashboard from './pages/Dashboard';
import Market from './pages/Market';
import Portfolio from './pages/Portfolio';
import Watchlist from './pages/Watchlist';
import History from './pages/History';
import Settings from './pages/Settings';
import Login from './pages/Login';
import { getCurrentUser, loginUser, registerUser, logoutUser } from './services/authApi';
import { getAccountBootstrap, addWatchlistSymbol, removeWatchlistSymbol, recordWalletTransaction, submitTrade } from './services/accountApi';

import { INITIAL_STOCKS } from './data/initialStocks';
import { fetchMarketStocks } from './services/marketApi';
import { financialReducer, INITIAL_FINANCIAL_STATE } from './reducers/financialReducer';

export default function App() {
  const navigate = useNavigate();

  const [watchlist, setWatchlist] = useState([]);
  const [theme, setTheme] = useState('dark');
  const [user, setUser] = useState(null);

  const [financialState, dispatchFinancialAction] = useReducer(
    financialReducer,
    INITIAL_FINANCIAL_STATE,
  );
  const { cashBalance, portfolio, transactions } = financialState;
  const [stocks, setStocks] = useState(INITIAL_STOCKS);
  const [marketDataStatus, setMarketDataStatus] = useState({
    source: 'demo', loading: true, error: '', message: 'Loading market quotes…', lastUpdated: null,
  });

  const hydrateAccount = useCallback(async () => {
    const account = await getAccountBootstrap();
    dispatchFinancialAction({ type: 'HYDRATE_ACCOUNT', payload: account });
    setWatchlist(account.watchlist || []);
  }, []);

  // Restore the server session on refresh. No account information is trusted from localStorage.
  useEffect(() => {
    let cancelled = false;
    const restoreSession = async () => {
      try {
        const currentUser = await getCurrentUser();
        if (!cancelled && currentUser) {
          await hydrateAccount();
          if (cancelled) return;
          setUser(currentUser);
          if (!cancelled && window.location.pathname === '/login') {
            navigate('/dashboard', { replace: true });
          }
        }
      } catch (error) {
        console.error('Unable to restore Cribly session:', error);
      }
    };
    restoreSession();
    return () => { cancelled = true; };
  }, [navigate, hydrateAccount]);

  // Load quotes on entry and refresh them periodically. Finnhub REST calls are
  // deliberately throttled to once per minute to avoid exhausting free-tier limits.
  useEffect(() => {
    let cancelled = false;
    const loadQuotes = async () => {
      if (cancelled) return;
      setMarketDataStatus((prev) => ({ ...prev, loading: true, error: '' }));
      try {
        const result = await fetchMarketStocks();
        if (cancelled) return;
        setStocks(result.stocks);
        setMarketDataStatus({
          source: result.source, loading: false, error: '', message: result.message, lastUpdated: new Date(),
        });
      } catch (error) {
        if (cancelled) return;
        setMarketDataStatus((prev) => ({
          ...prev, loading: false, error: error instanceof Error ? error.message : 'Unable to load market data.',
          message: 'Showing the last available prices.',
        }));
      }
    };

    const handleManualRefresh = () => loadQuotes();
    window.addEventListener('cribly-refresh-market-data', handleManualRefresh);
    loadQuotes();
    const intervalId = window.setInterval(loadQuotes, 60_000);
    return () => { cancelled = true; window.clearInterval(intervalId); window.removeEventListener('cribly-refresh-market-data', handleManualRefresh); };
  }, []);

  const handleToggleWatchlist = async (symbol) => {
    const exists = watchlist.includes(symbol);
    try {
      if (exists) await removeWatchlistSymbol(symbol);
      else await addWatchlistSymbol(symbol);
      setWatchlist((prev) => exists
        ? prev.filter((item) => item !== symbol)
        : [...prev, symbol]);
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Unable to update your watchlist.');
    }
  };

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleLogin = async (credentials) => {
    const authenticatedUser = await loginUser(credentials);
    await hydrateAccount();
    setUser(authenticatedUser);
    navigate('/dashboard', { replace: true });
  };

  const handleSignUp = async (accountDetails) => {
    const registeredUser = await registerUser(accountDetails);
    await hydrateAccount();
    setUser(registeredUser);
    navigate('/dashboard', { replace: true });
  };

  const handleLogout = async () => {
    try { await logoutUser(); } catch (error) { console.warn('Server logout could not be confirmed:', error); }
    setUser(null);
    setWatchlist([]);
    dispatchFinancialAction({ type: 'HYDRATE_ACCOUNT', payload: INITIAL_FINANCIAL_STATE });
    navigate('/login', { replace: true });
  };

  const handleFundsTransaction = async ({ mode, amount }) => {
    if (!Number.isFinite(amount) || amount <= 0) return false;
    try {
      await recordWalletTransaction({ mode, amount });
      try { await hydrateAccount(); } catch (refreshError) { console.error('Wallet updated, but account refresh failed:', refreshError); }
      return true;
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Unable to record the wallet transaction.');
      return false;
    }
  };

  const handleExecuteTrade = async ({ symbol, type, qty }) => {
    try {
      await submitTrade({ symbol, type, qty });
      try { await hydrateAccount(); } catch (refreshError) { console.error('Trade completed, but account refresh failed:', refreshError); }
      return true;
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Unable to execute this trade.');
      return false;
    }
  };

  /*
   * Login is outside the authenticated application.
   */
  if (!user) {
    return (
      <Routes>
        <Route
          path="/login"
          element={<Login onLogin={handleLogin} onSignUp={handleSignUp} />}
        />

        <Route
          path="*"
          element={<Navigate to="/login" replace />}
        />
      </Routes>
    );
  }

  return (
    <CurrencyProvider>
      <div className={`app-container ${theme}`}>
        <Sidebar onLogout={handleLogout} />

        <div className="main-content">
          <Navbar
            user={user}
            theme={theme}
            onToggleTheme={handleToggleTheme}
            cashBalance={cashBalance}
          />

          <TickerBar stocks={stocks} marketDataStatus={marketDataStatus} />

          <main className="page-container">
            <Routes>
              <Route
                path="/dashboard"
                element={
                  <Dashboard
                    user={user}
                    portfolio={portfolio}
                    stocks={stocks}
                    cashBalance={cashBalance}
                    onFundsTransaction={handleFundsTransaction}
                    marketDataStatus={marketDataStatus}
                  />
                }
              />

              <Route
                path="/market"
                element={
                  <Market
                    stocks={stocks}
                    marketDataStatus={marketDataStatus}
                    onRefreshMarketData={() => window.dispatchEvent(new CustomEvent('cribly-refresh-market-data'))}
                    watchlist={watchlist}
                    onToggleWatchlist={handleToggleWatchlist}
                    onExecuteTrade={handleExecuteTrade}
                    portfolio={portfolio}
                    cashBalance={cashBalance}
                  />
                }
              />

              <Route
                path="/portfolio"
                element={
                  <Portfolio
                    stocks={stocks}
                    holdings={portfolio}
                    cashBalance={cashBalance}
                    onExecuteTrade={handleExecuteTrade}
                  />
                }
              />

              <Route
                path="/watchlist"
                element={
                  <Watchlist
                    stocks={stocks}
                    watchlist={watchlist}
                    onToggleWatchlist={handleToggleWatchlist}
                    onExecuteTrade={handleExecuteTrade}
                    cashBalance={cashBalance}
                    portfolio={portfolio}
                  />
                }
              />

              <Route
                path="/history"
                element={
                  <History
                    transactions={transactions}
                  />
                }
              />

              <Route
                path="/settings"
                element={<Settings />}
              />

              <Route
                path="/login"
                element={
                  <Navigate
                    to="/dashboard"
                    replace
                  />
                }
              />

              <Route
                path="*"
                element={
                  <Navigate
                    to="/dashboard"
                    replace
                  />
                }
              />
            </Routes>
          </main>
        </div>
      </div>
    </CurrencyProvider>
  );
}
