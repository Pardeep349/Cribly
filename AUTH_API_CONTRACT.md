# Cribly API contract

The React frontend calls the local Express API through `/api`.

- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- Account, wallet, watchlist, trade and market endpoints are handled by `server/api.mjs`.

The Express adapter translates HTTP requests into the API event shape used by the application service layer. Authentication cookies remain HttpOnly and session tokens are stored hashed in MySQL.
