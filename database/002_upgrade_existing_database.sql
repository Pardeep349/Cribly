-- Legacy infrastructure upgrade. For username/password auth, also run 005_username_auth_migration.sql.
-- It does not drop or delete existing rows.
USE cribly_db;
CREATE TABLE IF NOT EXISTS auth_sessions (
  session_hash CHAR(64) PRIMARY KEY,user_id INT NOT NULL,expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sessions_user_expiry(user_id,expires_at),
  CONSTRAINT fk_session_user FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS auth_rate_limits (
  bucket_key VARCHAR(191) PRIMARY KEY,hits INT UNSIGNED NOT NULL DEFAULT 0,
  window_started_at DATETIME NOT NULL,blocked_until DATETIME NULL
) ENGINE=InnoDB;

-- The original coursework trigger recalculates day_change_pct from the previous quote,
-- not the market day's previous close. Remove it for the production quote-sync API.
DROP TRIGGER IF EXISTS trg_stocks_before_update;
DROP TRIGGER IF EXISTS trg_stocks_after_update;

CREATE TABLE IF NOT EXISTS market_data_state (
  state_id TINYINT UNSIGNED PRIMARY KEY,
  last_attempt_at DATETIME NULL,
  last_success_at DATETIME NULL,
  CHECK (state_id = 1)
) ENGINE=InnoDB;
INSERT IGNORE INTO market_data_state(state_id,last_attempt_at,last_success_at) VALUES(1,NULL,NULL);
