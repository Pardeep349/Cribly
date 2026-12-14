# Cribly

Cribly is a React + Vite stock-market simulator with a local Express API and MySQL database.

## Requirements
- Node.js 20+
- MySQL 8+
- npm

## Setup
1. Copy `.env.example` to `.env` and fill in your local MySQL password and a strong `CRIBLY_MASTER_PASSWORD`.
2. Install dependencies: `npm install`
3. Ensure your MySQL database and schema are ready (see `database/` and `TESTING.md`).

## Run locally
```bash
npm run dev:full
```
Open the Vite URL shown in the terminal (normally http://localhost:5173). Vite proxies `/api` requests to the Express API at `http://localhost:3001`.

Alternatively, run the processes in separate terminals:
```bash
npm run dev:server
npm run dev
```

## Tests
```bash
npm run test:run
npm run test:coverage
```

The backend is a normal Express server. Netlify Functions and Netlify configuration have been removed.
