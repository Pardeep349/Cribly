USE cribly_db;

SELECT DATABASE() AS connected_database, VERSION() AS mysql_version;
SELECT COUNT(*) AS stock_count FROM stocks;
SELECT sector_name FROM sectors ORDER BY sector_name;
SELECT symbol,company_name,current_price,day_change_pct FROM stocks ORDER BY symbol;

SELECT table_name
FROM information_schema.tables
WHERE table_schema=DATABASE()
  AND table_name IN (
    'users','wallets','stocks','sectors','holdings','trades','watchlist',
    'wallet_transactions','audit_log','auth_sessions',
    'auth_rate_limits'
  )
ORDER BY table_name;

SELECT column_name,data_type,is_nullable
FROM information_schema.columns
WHERE table_schema=DATABASE() AND table_name='users'
ORDER BY ordinal_position;

SELECT trigger_name,event_object_table,event_manipulation,action_timing
FROM information_schema.triggers
WHERE trigger_schema=DATABASE()
ORDER BY event_object_table,trigger_name;

-- After a test signup, this should show the account and its wallet.
-- Do not paste password hashes into chat.
SELECT u.user_id,u.full_name,u.username,u.email,w.balance,w.currency
FROM users u LEFT JOIN wallets w ON w.user_id=u.user_id
ORDER BY u.user_id DESC LIMIT 10;
