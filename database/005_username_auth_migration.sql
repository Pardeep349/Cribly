-- Cribly username/password authentication migration.
-- Safe for existing accounts: old rows are retained and assigned a generated username.
-- Run once against cribly_db before starting the updated application.
USE cribly_db;

SET @has_username = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema=DATABASE() AND table_name='users' AND column_name='username'
);
SET @ddl = IF(@has_username=0,
  'ALTER TABLE users ADD COLUMN username VARCHAR(40) NULL AFTER full_name',
  'SELECT ''username column already exists'' AS migration_status');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE users
SET username=CONCAT('user',user_id)
WHERE username IS NULL OR username='';

SET @has_username_index = (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema=DATABASE() AND table_name='users' AND index_name='uq_users_username'
);
SET @ddl = IF(@has_username_index=0,
  'CREATE UNIQUE INDEX uq_users_username ON users(username)',
  'SELECT ''username index already exists'' AS migration_status');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

ALTER TABLE users MODIFY username VARCHAR(40) NOT NULL;
ALTER TABLE users MODIFY email VARCHAR(80) NULL;

-- Pending OTP records are obsolete. Existing user accounts and all trading data remain.
DROP TABLE IF EXISTS email_verification_otps;

SET @has_verified_column = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema=DATABASE() AND table_name='users' AND column_name='email_verified_at'
);
SET @ddl = IF(@has_verified_column>0,
  'ALTER TABLE users DROP COLUMN email_verified_at',
  'SELECT ''email verification column already absent'' AS migration_status');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;
