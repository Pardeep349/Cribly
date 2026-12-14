-- Optional least-privilege database account for Netlify Functions.
-- Run as the Railway database administrator after the schema is installed.
-- Replace the password before executing. Do not commit the real password.
CREATE USER IF NOT EXISTS 'cribly_app'@'%' IDENTIFIED BY 'REPLACE_WITH_A_LONG_RANDOM_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE ON cribly_db.* TO 'cribly_app'@'%';
FLUSH PRIVILEGES;

-- Use this account in MYSQL_PUBLIC_URL / DB_USER variables for the app.
-- Run schema changes and migrations with the administrator account, not this app account.
