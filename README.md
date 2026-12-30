# Ad Copy Panel

A four-agent workspace for Google Ads copy. Enter a campaign brief to get 15 validated headlines, two scores per headline, and a five-headline shortlist with moderator reasons. Star favourites or export the shortlist and descriptions to Google Ads Editor CSV. Guests can try the workspace. Signed-in users can revisit new private boards from their account.

![Ad Copy Panel homepage with an interactive agent preview](docs/screenshot.png)

**Live URL:** Pending Vercel and Railway deployment. The local demo is at [localhost:8080](http://localhost:8080).

## Run with Docker

From the repository root, start Docker Desktop or Docker Engine and run:

```sh
docker compose up --build
```

Open [the homepage](http://localhost:8080) or [the workspace](http://localhost:8080/workspace) and [the FastAPI Swagger UI](http://localhost:8000/docs). Startup applies the database migrations and loads five fictional sample boards. The PostgreSQL volume preserves boards and stars across restarts.

Demo mode runs without credentials. To run the live agents, copy `.env.example` to `.env`, add your Gemini key to the backend environment, and rerun Compose. Get a key from [Google AI Studio](https://aistudio.google.com/app/apikey).

## Environment variables

- Compose: `GEMINI_API_KEY`, `GEMINI_MODEL`, `FRONTEND_PORT`, `BACKEND_PORT`
- Railway: `GEMINI_API_KEY`, `GEMINI_MODEL`, `DATABASE_URL`, `CORS_ORIGINS`, `RAILWAY_DOCKERFILE_PATH`, `PORT`
- Vercel: `VITE_API_BASE_URL`

## Repository layout

```text
frontend/                 React/Vite app and Dockerfile
backend/
  app/api/                FastAPI routes
  app/services/           Panel orchestration and AI calls
  app/models/             Validation models and SQL repository
  app/prompts/            Versioned agent prompts
  migrations/             Numbered PostgreSQL migrations
  tests/                  Unit tests and Compose smoke test
seed/                     Fictional briefs and idempotent loader
docker-compose.yml
.github/workflows/ci.yml
.env.example
README.md
DECISIONS.md
```

## Database schema

| Table | Stores |
| --- | --- |
| `briefs` | Product, audience, rules, agent mode, descriptions and rejected drafts |
| `headlines` | A brief's numbered headlines, character counts and star state |
| `scores` | Each critic's score and reason per headline, with brand compliance when assessed |
| `shortlists` | Five ranked picks per brief with moderator reasons |
| `accounts`, `account_sessions`, `auth_attempts` | Password hashes, expiring session digests, and attempt limits |
| `schema_migrations` | Applied migration filenames |

Headlines have a composite key of brief ID and headline ID. Scores and shortlist picks reference that key. See [the initial SQL migration](backend/migrations/001_initial.sql) and [the accounts migration](backend/migrations/002_accounts.sql).

## Demo

1. Open **Workspace** and select **Chairside Planner** or enter a custom brief, then click **Run panel**.
2. Review the 15 headlines, customer and brand scores, and reasons. Star a headline and open **Starred**.
3. In **Character check**, click **Try over-limit example**. The API rejects the example with a server-calculated count.
4. Open **Final shortlist** to see the moderator's five picks and reasons.
5. Optional: review descriptions and export a draft CSV with a campaign, ad group and real final URL. Preview the result in Google Ads Editor before posting changes. [Google Ads Editor CSV guidance](https://support.google.com/google-ads/editor/answer/56368)

## Interface

Use the top navigation to move between Home, Workspace and How it works. The homepage example slides between four personas with buttons or arrow controls. The workspace has a Starred toggle and collapsible tools and export sections. The motion switch and your system setting can disable nonessential transitions.

Sign in or create an account from the header. New boards created while signed in belong to that account. Guests can share unlisted board links.

## Tests

Run the backend tests from the repository root:

```sh
python -m pip install -r backend/requirements.txt
python -m unittest discover -s backend/tests -v
```

For the frontend build:

```sh
cd frontend
npm ci
npm run build
```

With Compose running in demo mode, run `python backend/tests/smoke.py` from the repository root. GitHub Actions runs the unit tests, frontend build, and the Docker Compose smoke test.

## Deploy

1. Merge the feature PR into `main` after CI passes.
2. Add a Railway PostgreSQL service and import the GitHub repo as a backend service. Keep the Railway root directory at the repository root so the Docker build can include `seed/`. Point `RAILWAY_DOCKERFILE_PATH` to `backend/Dockerfile`, configure `/api/health` as the health check, and generate a public domain. [Railway Dockerfiles](https://docs.railway.com/builds/dockerfiles)
3. Set `DATABASE_URL` to the Railway PostgreSQL service's database URL reference. Set the Gemini backend variables if using live agents.
4. Import the repo into Vercel using the `frontend` root and Vite preset. Set `VITE_API_BASE_URL` to the Railway backend's HTTPS origin.
5. Set Railway's `CORS_ORIGINS` to the Vercel frontend origin. Verify the live board and demo, then update the live URL above.

See [DECISIONS.md](DECISIONS.md) for architecture choices and trade-offs.
