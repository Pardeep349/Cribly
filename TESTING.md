# Cribly local testing

## Frontend/component tests
Cribly uses Vitest, jsdom and React Testing Library.

```bash
npm install
npm run test:run
npm test
npm run test:coverage
```

## Run the app with the local backend
Configure `.env` first, then run:

```bash
npm run dev:full
```

Vite serves the React app (normally port 5173) and proxies `/api` requests to Express (port 3001).

## API health check
With both servers running:

```bash
curl -i http://localhost:5173/api/health
```

Expected healthy response includes `"status":"ok"` and `"missingTables":[]`.

## Database safety
Use your local `cribly_db` for normal development. For automated database integration tests, create a separate test database before running destructive test fixtures. The current Vitest suite tests frontend components and does not modify MySQL data.
