import dotenv from 'dotenv';
// Load local developer secrets first, then fill any missing values from .env.
dotenv.config({ path: '.env.local' });
dotenv.config();
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cors from 'cors';

const app = express();
app.disable('x-powered-by');
app.use(helmet({ crossOriginEmbedderPolicy: false }));

// Always allow the production GitHub Pages origin and local Vite development.
// FRONTEND_ORIGIN can add more comma-separated origins in Render; it does not
// replace these defaults. Origins must not include a path such as /DayMark/.
const defaultOrigins = [
  'https://loai-radwan.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173'
];
const configuredOrigins = (process.env.FRONTEND_ORIGIN || '')
  .split(',').map(origin => origin.trim()).filter(Boolean);
const allowedOrigins = new Set([...defaultOrigins, ...configuredOrigins]);
console.log('Daymark CORS allowed origins:', [...allowedOrigins]);
app.use(cors({
  origin(origin, callback) {
    console.log('Daymark CORS request origin:', origin || '(no origin)');
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    console.warn('Daymark CORS rejected origin:', origin);
    return callback(new Error('Origin is not allowed by Daymark API CORS policy.'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '96kb' }));
app.use('/api/', rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }));

const supabaseConfig = () => ({
  url: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
  anonKey: process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
});

async function requireUser(req, res) {
  const { url, anonKey } = supabaseConfig();
  const bearer = req.get('authorization') || '';
  const accessToken = bearer.startsWith('Bearer ') ? bearer.slice(7) : '';
  if (!url || !anonKey) {
    res.status(503).json({ error: 'Account verification is not configured on the server.' });
    return false;
  }
  if (!accessToken) {
    res.status(401).json({ error: 'Sign in to use Daymark AI.' });
    return false;
  }
  try {
    const verified = await fetch(`${url.replace(/\/$/, '')}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` }
    });
    if (!verified.ok) {
      res.status(401).json({ error: 'Your sign-in session is invalid or expired. Please sign in again.' });
      return false;
    }
    return true;
  } catch {
    res.status(503).json({ error: 'Could not verify your account right now.' });
    return false;
  }
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'daymark-api', ai: 'gemini' }));

app.post('/api/gemini/chat', async (req, res) => {
  if (!(await requireUser(req, res))) return;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'Gemini is not configured. Add GEMINI_API_KEY to the backend environment.' });

  const { contents, systemInstruction, tools } = req.body || {};
  if (!Array.isArray(contents) || contents.length === 0 || contents.length > 40) {
    return res.status(400).json({ error: 'The conversation is invalid or too long. Start a new chat and try again.' });
  }
  if (typeof systemInstruction !== 'string' || systemInstruction.length > 24_000) {
    return res.status(400).json({ error: 'The assistant instructions are invalid.' });
  }
  if (!Array.isArray(tools) || tools.length > 4) {
    return res.status(400).json({ error: 'The assistant tools are invalid.' });
  }

  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        tools,
        generationConfig: { temperature: 0.7, maxOutputTokens: 1200 }
      })
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const message = data.error?.message || 'Gemini could not complete the request.';
      // Preserve the upstream HTTP status and a useful, sanitised explanation for debugging.
      const status = [400, 401, 403, 404, 429].includes(upstream.status) ? upstream.status : 502;
      console.error(`Gemini API returned HTTP ${upstream.status}: ${message}`);
      return res.status(status).json({
        error: message,
        provider: 'gemini',
        status: upstream.status,
        hint: upstream.status === 400 ? 'Check the model name and request format.'
          : upstream.status === 401 ? 'Check that GEMINI_API_KEY is a valid Gemini API key.'
          : upstream.status === 403 ? 'Check that the key is permitted to use the Gemini API and that the project is eligible.'
          : upstream.status === 404 ? 'Check the model name. Use gemini-3.5-flash-lite or gemini-3.8-flash.'
          : upstream.status === 429 ? 'The free-tier request or token quota may be exhausted. Check AI Studio rate limits and retry later.'
          : 'Check the backend logs for details.'
      });
    }
    res.set('Cache-Control', 'no-store');
    return res.json(data);
  } catch (error) {
    console.error('Gemini request failed:', error.message);
    return res.status(502).json({ error: 'Could not reach Gemini. Check your connection and try again.' });
  }
});

const port = Number(process.env.PORT || 3001);
app.listen(port, () => console.log(`Daymark API listening on ${port}`));
