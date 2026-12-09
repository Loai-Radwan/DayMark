# Daymark — Smart To-do with Gemini AI

Daymark is a React + JavaScript task manager with individual user accounts, cloud-synchronised task data and a Gemini-powered assistant. The existing task UI, priorities, search, PWA shell, notifications and account system are retained.

## Features
- Email/password sign-up, sign-in, sign-out and password reset through Supabase Auth
- Private profiles and per-user tasks protected by Supabase Row Level Security
- Tasks synchronised to the signed-in user's Supabase account
- Separate AI conversation history stored locally per account
- Task creation, editing, completion, deletion, priorities, categories, search and Today / Upcoming / Important / Completed views
- Gemini assistant with text chat and function calling for task management, schedule lookup, reminders, productivity insights and navigation
- Optional voice conversation using the browser's built-in speech recognition and speech synthesis; Gemini handles the understanding and responses
- Server-side Gemini API key, authenticated AI requests and rate limiting
- Responsive installable PWA

## AI provider and cost
Daymark uses the Gemini Developer API, with `gemini-3.5-flash-lite` as the default model. Google currently lists a free tier for this model, subject to model availability, request quotas and rate limits. Free access is not unlimited and Google can change its limits. Google's pricing page currently says free-tier content may be used to improve its products; review Google's terms before sending sensitive personal information. See the [Gemini API pricing page](https://ai.google.dev/gemini-api/docs/pricing).

Voice input and spoken replies use the browser's Web Speech APIs. This avoids sending raw microphone audio to a paid real-time voice model. Speech recognition support varies by browser and device; Chrome on Android is recommended. Text chat remains available if voice recognition is unsupported.

## Requirements
- Node.js 20+
- A Gemini API key from [Google AI Studio](https://aistudio.google.com/app/apikey)
- A Supabase project for accounts and cloud task storage
- HTTPS in production for microphone permissions and service workers; localhost is allowed for development

## Configure accounts and database
1. Create a project at https://supabase.com/.
2. In the Supabase dashboard, open **SQL Editor**, paste the complete contents of `supabase-schema.sql`, and run it. This creates the per-user `profiles` and `tasks` tables, the profile creation trigger, and Row Level Security policies.
3. In **Project Settings → API**, copy the Project URL and the publishable/anon key. The anon key is designed to be used by the browser when Row Level Security is enabled; never put a service-role key in the frontend.
4. Add these frontend build variables: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
5. Add `SUPABASE_URL` and `SUPABASE_ANON_KEY` to the backend environment so it can verify the signed-in user before forwarding AI requests.
6. In **Authentication → URL Configuration**, set the site URL to your deployed web address and add that address to the allowed redirect URLs.
7. Run the SQL schema before allowing users to sign up. Each user's tasks are scoped to their Supabase `auth.users` ID.

Do not use the Supabase service-role key in the browser or commit secrets to GitHub. Existing Supabase projects should re-run the current schema SQL if they need the latest task columns and policies.

## Configure Gemini
1. Open [Google AI Studio API keys](https://aistudio.google.com/app/apikey) and create an API key.
2. In the project root, create or edit `.env.local` and add `GEMINI_API_KEY=your_actual_key` (never prefix it with `VITE_`). The Express backend now loads `.env.local` as well as `.env`.
3. Add `GEMINI_MODEL=gemini-3.5-flash-lite` to the same file, or leave it out to use that default. Also add `SUPABASE_URL` and `SUPABASE_ANON_KEY` for server-side account verification.

## Run locally

```bash
npm install
# Create .env.local in the project root and add GEMINI_API_KEY, SUPABASE_URL and SUPABASE_ANON_KEY
npm run server
```

In a second terminal:

```bash
npm run dev
```

Open the Vite URL, sign in, and open the floating sparkle button. Use text chat or choose **Start voice chat** and allow microphone access. The Vite development server proxies `/api` to the backend on port 3001.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Backend only | Secret key for Gemini Developer API |
| `GEMINI_MODEL` | Backend only | Defaults to `gemini-3.5-flash-lite` |
| `PORT` | Backend | Defaults to `3001` |
| `VITE_SUPABASE_URL` | Frontend build | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Frontend build | Supabase public anon key; access is restricted by RLS |
| `SUPABASE_URL` | Backend | Supabase URL used to validate user access tokens |
| `SUPABASE_ANON_KEY` | Backend | Supabase anon key used for token validation |

## Production deployment
Deploy the Vite build and Express API behind the same HTTPS origin, or configure a trusted reverse proxy so `/api/*` is routed to Express. Set `GEMINI_API_KEY`, `GEMINI_MODEL`, `SUPABASE_URL` and `SUPABASE_ANON_KEY` on the server. Never expose the Gemini key in React or commit `.env` / `.env.local` to GitHub. The AI endpoint verifies the Supabase access token and applies rate limiting; production deployments should additionally set per-account usage quotas and monitoring.

## Important implementation boundaries
- Gemini text requests are made through the authenticated backend; the API key is never sent to the browser.
- The AI assistant's voice mode uses browser speech recognition for microphone input and browser speech synthesis for spoken output. It is not Gemini Live's native audio-to-audio service. Browser support, language packs and permissions vary; typed chat is the fallback.
- Gemini free-tier access has quotas and can be unavailable after limits are reached. This project does not guarantee unlimited free usage.
- Tasks are loaded from and automatically saved to the signed-in user's Supabase account. Row Level Security scopes reads and writes to `auth.uid()`.
- AI conversation history is stored locally per account on that device and is not synchronised between devices.
- Task deletion requires a confirmation dialog. The assistant cannot execute arbitrary SQL or code.
- The existing notification implementation fires while the app is open. Closed-app scheduled reminders still require push-subscription storage, VAPID credentials and an authenticated scheduler.
- This is an installable responsive PWA, not a native Android/iOS store binary. Capacitor packaging can be added separately.

## Build check

```bash
npm run build
```
# DayMark
