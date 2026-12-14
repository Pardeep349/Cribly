import 'dotenv/config';
import express from 'express';
import { handler } from './api.mjs';

const app = express();
const PORT = Number(process.env.API_PORT || 3001);

app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.use('/api', async (req, res) => {
  try {
    const headers = Object.fromEntries(
      Object.entries(req.headers).map(([key, value]) => [
        key.toLowerCase(),
        Array.isArray(value) ? value.join(', ') : String(value ?? ''),
      ])
    );

    const event = {
      httpMethod: req.method,
      path: req.path,
      rawUrl: `${req.protocol}://${req.get('host')}${req.originalUrl}`,
      headers,
      queryStringParameters: Object.fromEntries(
        Object.entries(req.query).map(([key, value]) => [
          key,
          Array.isArray(value) ? value.join(',') : String(value ?? ''),
        ])
      ),
      body: req.body === undefined ? null : JSON.stringify(req.body),
      isBase64Encoded: false,
    };

    const result = await handler(event);
    const responseHeaders = result.headers || {};
    for (const [name, value] of Object.entries(responseHeaders)) {
      if (value !== undefined && value !== null) res.setHeader(name, value);
    }
    res.status(result.statusCode || 200);
    if (result.statusCode === 204 || result.body === '') return res.end();
    return res.send(result.body ?? '');
  } catch (error) {
    console.error('Cribly server adapter error:', error);
    return res.status(500).json({ message: 'The server could not complete the request.' });
  }
});

app.use((error, _req, res, _next) => {
  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Request body must be valid JSON.' });
  }
  console.error('Cribly Express error:', error);
  return res.status(500).json({ message: 'The server could not complete the request.' });
});

app.listen(PORT, () => {
  console.log(`Cribly API server listening at http://localhost:${PORT}`);
});
