-- Cribly production schema (MySQL 8.0+).
-- SAFE TO RE-RUN: no DROP DATABASE / no demo users / no sample transactions.
CREATE DATABASE IF NOT EXISTS cribly_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE cribly_db;

CREATE TABLE IF NOT EXISTS users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(80) NOT NULL,
  username VARCHAR(40) NOT NULL UNIQUE,
  email VARCHAR(80) NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  user_role ENUM('ADMIN','USER') NOT NULL DEFAULT 'USER',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS wallets (
  wallet_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  balance DECIMAL(14,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  CONSTRAINT fk_wallet_user FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sectors (
  sector_id INT AUTO_INCREMENT PRIMARY KEY,
  sector_name VARCHAR(30) NOT NULL UNIQUE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS stocks (
  stock_id INT AUTO_INCREMENT PRIMARY KEY,
  symbol VARCHAR(10) NOT NULL UNIQUE,
  company_name VARCHAR(60) NOT NULL,
  sector_id INT NOT NULL,
  current_price DECIMAL(12,2) NOT NULL CHECK (current_price > 0),
  day_change_pct DECIMAL(6,2) NOT NULL DEFAULT 0,
  CONSTRAINT fk_stock_sector FOREIGN KEY(sector_id) REFERENCES sectors(sector_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS trades (
  trade_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  stock_id INT NOT NULL,
  trade_type ENUM('BUY','SELL') NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  price DECIMAL(12,2) NOT NULL CHECK (price > 0),
  trade_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_trades_user_date(user_id,trade_date),
  CONSTRAINT fk_trade_user FOREIGN KEY(user_id) REFERENCES users(user_id),
  CONSTRAINT fk_trade_stock FOREIGN KEY(stock_id) REFERENCES stocks(stock_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS holdings (
  user_id INT NOT NULL,
  stock_id INT NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  avg_buy_price DECIMAL(12,2) NOT NULL CHECK (avg_buy_price > 0),
  PRIMARY KEY(user_id,stock_id),
  CONSTRAINT fk_holding_user FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_holding_stock FOREIGN KEY(stock_id) REFERENCES stocks(stock_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS watchlist (
  user_id INT NOT NULL,
  stock_id INT NOT NULL,
  added_on DATE NOT NULL DEFAULT (CURRENT_DATE),
  PRIMARY KEY(user_id,stock_id),
  CONSTRAINT fk_watch_user FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_watch_stock FOREIGN KEY(stock_id) REFERENCES stocks(stock_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS wallet_transactions (
  wallet_txn_id INT AUTO_INCREMENT PRIMARY KEY,
  wallet_id INT NOT NULL,
  txn_type ENUM('DEPOSIT','WITHDRAW') NOT NULL,
  amount DECIMAL(14,2) NOT NULL CHECK (amount > 0),
  txn_date TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_wallet_txn_date(wallet_id,txn_date),
  CONSTRAINT fk_wallet_txn_wallet FOREIGN KEY(wallet_id) REFERENCES wallets(wallet_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_log (
  log_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  action VARCHAR(30) NOT NULL,
  details VARCHAR(200),
  logged_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_user_date(user_id,logged_at),
  CONSTRAINT fk_audit_user FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS auth_sessions (
  session_hash CHAR(64) PRIMARY KEY,
  user_id INT NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sessions_user_expiry(user_id,expires_at),
  CONSTRAINT fk_session_user FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS auth_rate_limits (
  bucket_key VARCHAR(191) PRIMARY KEY,
  hits INT UNSIGNED NOT NULL DEFAULT 0,
  window_started_at DATETIME NOT NULL,
  blocked_until DATETIME NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS market_data_state (
  state_id TINYINT UNSIGNED PRIMARY KEY,
  last_attempt_at DATETIME NULL,
  last_success_at DATETIME NULL,
  CHECK (state_id = 1)
) ENGINE=InnoDB;
INSERT IGNORE INTO market_data_state(state_id,last_attempt_at,last_success_at) VALUES(1,NULL,NULL);

-- Keep the existing wallet-creation behavior from the coursework schema.
DROP TRIGGER IF EXISTS trg_users_after_insert;
DROP TRIGGER IF EXISTS trg_trades_after_insert;
DELIMITER $$
CREATE TRIGGER trg_users_after_insert
AFTER INSERT ON users
FOR EACH ROW
BEGIN
  INSERT INTO wallets(user_id,balance) VALUES(NEW.user_id,0);
END$$
CREATE TRIGGER trg_trades_after_insert
AFTER INSERT ON trades
FOR EACH ROW
BEGIN
  DECLARE v_symbol VARCHAR(10);
  SELECT symbol INTO v_symbol FROM stocks WHERE stock_id=NEW.stock_id;
  INSERT INTO audit_log(user_id,action,details)
  VALUES(NEW.user_id,'TRADE',CONCAT(NEW.trade_type,' ',NEW.quantity,' x ',v_symbol,' @ ',NEW.price));
END$$
DELIMITER ;

-- Seed market reference data only. No demo accounts or fake user trades are inserted.
INSERT INTO sectors(sector_name) VALUES
 ('TECHNOLOGY'),('CONSUMER'),('COMMUNICATION'),('FINANCIAL')
ON DUPLICATE KEY UPDATE sector_name=VALUES(sector_name);

INSERT INTO stocks(symbol,company_name,sector_id,current_price,day_change_pct)
SELECT seed.symbol,seed.company_name,s.sector_id,seed.current_price,seed.day_change_pct
FROM (
 SELECT 'AAPL' symbol,'Apple Inc.' company_name,'TECHNOLOGY' sector,189.80 current_price,1.39 day_change_pct UNION ALL
 SELECT 'MSFT','Microsoft Corp.','TECHNOLOGY',395.61,-3.56 UNION ALL
 SELECT 'GOOGL','Alphabet Inc.','TECHNOLOGY',157.18,2.87 UNION ALL
 SELECT 'AMZN','Amazon.com Inc.','CONSUMER',183.52,0.56 UNION ALL
 SELECT 'NVDA','NVIDIA Corp.','TECHNOLOGY',895.67,4.09 UNION ALL
 SELECT 'TSLA','Tesla Inc.','CONSUMER',175.20,-2.40 UNION ALL
 SELECT 'META','Meta Platforms Inc.','TECHNOLOGY',500.00,0.35 UNION ALL
 SELECT 'NFLX','Netflix Inc.','COMMUNICATION',620.00,0.72 UNION ALL
 SELECT 'AMD','Advanced Micro Devices','TECHNOLOGY',165.00,-0.41 UNION ALL
 SELECT 'INTC','Intel Corp.','TECHNOLOGY',31.00,-0.80 UNION ALL
 SELECT 'ORCL','Oracle Corp.','TECHNOLOGY',125.00,0.21 UNION ALL
 SELECT 'IBM','International Business Machines','TECHNOLOGY',185.00,0.18 UNION ALL
 SELECT 'JPM','JPMorgan Chase & Co.','FINANCIAL',198.00,0.32 UNION ALL
 SELECT 'BAC','Bank of America Corp.','FINANCIAL',38.00,-0.14 UNION ALL
 SELECT 'V','Visa Inc.','FINANCIAL',275.00,0.27 UNION ALL
 SELECT 'WMT','Walmart Inc.','CONSUMER',67.00,0.44 UNION ALL
 SELECT 'KO','Coca-Cola Co.','CONSUMER',62.00,-0.08 UNION ALL
 SELECT 'DIS','Walt Disney Co.','COMMUNICATION',112.00,0.16 UNION ALL
 SELECT 'UBER','Uber Technologies Inc.','TECHNOLOGY',78.00,0.63 UNION ALL
 SELECT 'COST','Costco Wholesale Corp.','CONSUMER',850.00,0.22
) seed JOIN sectors s ON s.sector_name=seed.sector
ON DUPLICATE KEY UPDATE company_name=VALUES(company_name),sector_id=VALUES(sector_id);

CREATE OR REPLACE VIEW v_portfolio AS
SELECT u.user_id,u.full_name,s.symbol,s.company_name,h.quantity,h.avg_buy_price,s.current_price,
 ROUND(h.quantity*h.avg_buy_price,2) invested,
 ROUND(h.quantity*s.current_price,2) market_value,
 ROUND(h.quantity*(s.current_price-h.avg_buy_price),2) profit_loss
FROM holdings h JOIN users u ON u.user_id=h.user_id JOIN stocks s ON s.stock_id=h.stock_id;

CREATE OR REPLACE VIEW v_transaction_history AS
SELECT t.trade_id ref_no,t.user_id,t.trade_date txn_date,t.trade_type txn_type,s.symbol,t.quantity,t.price,
 ROUND(t.quantity*t.price,2) amount
FROM trades t JOIN stocks s ON s.stock_id=t.stock_id
UNION ALL
SELECT wt.wallet_txn_id,w.user_id,wt.txn_date,wt.txn_type,NULL,NULL,NULL,wt.amount
FROM wallet_transactions wt JOIN wallets w ON w.wallet_id=wt.wallet_id;

CREATE OR REPLACE VIEW v_market_overview AS
SELECT s.symbol,s.company_name,sc.sector_name,s.current_price,s.day_change_pct,
 CASE WHEN s.day_change_pct>0 THEN 'UP' WHEN s.day_change_pct<0 THEN 'DOWN' ELSE 'FLAT' END trend
FROM stocks s JOIN sectors sc ON sc.sector_id=s.sector_id;
