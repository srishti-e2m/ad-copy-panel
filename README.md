# Ad Copy Panel

Ad Copy Panel turns a campaign brief into 15 validated Google Ads headlines, two critiques per headline, and five ranked picks. Review the reasons, star favourites, and export the shortlist for Google Ads Editor.

**[Open the live workspace](https://ad-copy-panel.vercel.app/workspace)** · [API documentation](https://ad-copy-panel-production.up.railway.app/docs) · [Backend health](https://ad-copy-panel-production.up.railway.app/api/health)

![Ad Copy Panel homepage with an interactive preview of the four agents](docs/screenshot.png)

## Contents

- [Mentor demo](#mentor-demo)
- [Client review and ranking](#client-review-and-ranking)
- [Architecture](#architecture)
- [Stretch goals](#stretch-goals)
- [Run locally](#run-locally)
- [Data model](#data-model)
- [Repository layout](#repository-layout)
- [Verification](#verification)
- [Deployment](#deployment)

## Mentor demo

1. Open [Workspace](https://ad-copy-panel.vercel.app/workspace) and select **Chairside Planner**. Its audience is a busy dentist in Pune and its brand rules rule out discounts, guarantees, and superlatives. Click **Run panel**.
2. In **Headline board**, show 15 distinct headlines and compare the customer and brand scores and reasons.
3. In **Headline tools → Character check**, click **Try over-limit example**. The API counts 53 characters and rejects it against the limit of 30.
4. In **Final shortlist**, show the five picks and moderator reasons. Star an idea and switch to **Starred** to confirm that the human choice is available independently.
5. Open **Ad descriptions** or **Export shortlist CSV** to show the stretch goals.

The workspace indicates the active mode. **AI panel** runs the Gemini workflow when you submit a brief. **Demo mode** runs deterministic examples and template reviews without a model key. The starter board shows sample reviews until you run a new brief.

## Client review and ranking

1. Sign in and open **Clients**. Create a client, then create a brief or attach an unassigned private board from your recent account history. The five fictional examples have separate sample pages.
2. On the headline board, search copy and critic reasons, select **Shortlisted**, **Starred** or **Has feedback**, and combine brand status with a minimum customer score. Reset clears all filters. Sorting and filtering leave the saved shortlist and CSV unchanged.
3. Open **Add feedback** under any client headline. Choose **Keep**, **Revise** or **Avoid** and optionally add up to 240 characters. The next AI run for that client sends up to eight examples to Gemini’s writer. Explicit feedback comes first, newest first, then starred ideas from recent boards. The writer gets guidance from those examples and Python excludes exact case-insensitive matches to selected Avoid entries. Keep sensitive information out of notes.
4. Choose **Create review link** to share all current and future boards for that client. Anyone with the link can see the briefs, copy, reviews, stars and picks. Owner notes and editing controls stay private. **Revoke link** blocks future requests. It cannot recall copies already viewed.

**Ranking.** Gemini’s moderator considers only brand-compliant headlines, weighing relevance, brand fit and variety. Each pick has its own reason. Average score is (customer + brand) / 2 and is available as a separate sort. Template boards prioritise a new angle, then higher combined scores, then earlier draft order.

**Fallback.** A truncated model response or failed AI run returns an error without saving a partial board. For a panel error or timeout, choose **Use templates** to create a labelled demo board without another Gemini call. Templates ignore feedback and need manual brand review. Earlier AI requests may already have consumed tokens.

## Architecture

```mermaid
flowchart LR
    Browser["Browser<br/>Brief, review board, favourites"] <-->|"HTTPS and JSON"| FrontAPI["FastAPI on Railway<br/>Validation, orchestration, sessions"]
    Vercel["Vercel<br/>React and Vite bundle"] -->|"Serves app"| Browser
    FrontAPI <-->|"HTTPX and JSON"| Gemini["Gemini API<br/>Four versioned agent prompts"]
    FrontAPI <-->|"psycopg via private network"| PG["PostgreSQL on Railway<br/>Boards, scores, picks, accounts"]
```

| Agent | Role | Output |
| --- | --- | --- |
| Copywriter | Drafts search headlines and descriptions from the campaign brief | Candidate copy |
| Customer persona | Judges relevance and click appeal as the buyer described in the brief | A 1–10 score and reason per headline |
| Brand manager | Reviews voice, brand rules, and unsupported claims | A 1–10 score, reason, and compliance flag per headline |
| Moderator | Ranks eligible ideas using both critiques and the variety of the set | Five ranked headline IDs with reasons |

FastAPI validates the writer's drafts before it sends 15 unique headlines to both critics concurrently. Python trims and normalizes the text, counts wide characters as two, and rejects duplicate or over-limit headlines. The moderator receives only the brand-compliant options. The API verifies review coverage and shortlist IDs, then commits the complete board in one PostgreSQL transaction.

Guests can open unlisted board links. Signed-in users can open their private saved boards from **Account**. The API checks ownership for private boards before returning them, changing favourites, or exporting CSV. The browser uses the public API origin. Gemini and PostgreSQL credentials stay in the backend environment.

See [DECISIONS.md](DECISIONS.md) for design trade-offs and implementation limits. [Google Ads responsive search ad limits](https://support.google.com/google-ads/answer/7684791)

## Stretch goals

| Goal | What ships | Where to try it |
| --- | --- | --- |
| Ad descriptions | The writer proposes descriptions. The server checks them against the 90-character limit. The workspace shows their lengths for manual review. | Expand **Ad descriptions** on a board. |
| Google Ads Editor export | A responsive search ad CSV includes the five shortlisted headlines, descriptions, campaign, ad group, and final URL. | Expand **Export shortlist CSV**, fill in the campaign details, and download. |

Import the CSV into Google Ads Editor, check the column mapping, and preview the ad before publishing. The app also includes an interactive agent preview, collapsible workspace sections, and a reduced-motion switch. [Google Ads Editor CSV guidance](https://support.google.com/google-ads/editor/answer/56368)

## Run locally

Start Docker Desktop or Docker Engine, then run from the repository root:

```sh
docker compose up --build
```

- [Homepage](http://localhost:8080) and [workspace](http://localhost:8080/workspace)
- [FastAPI Swagger UI](http://localhost:8000/docs)

Compose starts Nginx, FastAPI, and PostgreSQL. Startup applies migrations and loads five fictional sample boards. The database volume keeps boards and favourites across restarts.

For live agents locally, copy `.env.example` to `.env`, add a Gemini key, and rerun Compose. Leave the key empty to run in demo mode. Check that the configured model is available to the Google AI Studio project that owns the key. [Google AI Studio API keys](https://aistudio.google.com/app/apikey)

### Environment variable names

| Runtime | Variables |
| --- | --- |
| Docker Compose | `GEMINI_API_KEY`, `GEMINI_MODEL`, `FRONTEND_PORT`, `BACKEND_PORT` |
| Railway backend | `GEMINI_API_KEY`, `GEMINI_MODEL`, `DATABASE_URL`, `CORS_ORIGINS`, `RAILWAY_DOCKERFILE_PATH`, `PORT` |
| Vercel frontend | `VITE_API_BASE_URL` |

## Data model

| Table | Purpose |
| --- | --- |
| `briefs` | Campaign inputs, owner when signed in, run mode, descriptions, and rejected drafts |
| `headlines` | Headline text, checked count, and favourite state |
| `scores` | Customer and brand scores and reasons, plus the brand compliance flag |
| `shortlists` | Moderator rank and reason for each selection |
| `clients` | Owner, client name and optional revocable sharing key. A brief can belong to one client under the same owner |
| `headline_feedback` | One editable verdict and note per client headline |
| `accounts`, `account_sessions`, `auth_attempts` | Password hashes, expiring session digests, and authentication attempt limits |
| `schema_migrations` | Applied migration filenames |

Each headline is identified by `(brief_id, id)`. Critic reviews and shortlist selections reference that same key. See the [initial schema](backend/migrations/001_initial.sql) and [accounts migration](backend/migrations/002_accounts.sql), plus the [client review migration](backend/migrations/003_client_review.sql).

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
seed/                     Fictional briefs and seed loader
docker-compose.yml        Local frontend, backend, and database
.github/workflows/ci.yml   Pull request verification
.env.example               Local configuration template
README.md                  Demo, architecture, and setup
DECISIONS.md               Design decisions and trade-offs
```

## Verification

Run from the repository root:

```sh
python -m pip install -r backend/requirements.txt
python -m unittest discover -s backend/tests -v
```

With Compose running in demo mode, run `python backend/tests/smoke.py`. It exercises generation, scoring, the shortlist, stars, CSV, sign-in, and private board access through the local frontend origin.

To build the frontend independently, run `npm ci` and `npm run build` inside `frontend/`. The [GitHub Actions workflow](https://github.com/srishti-e2m/ad-copy-panel/actions) runs the backend tests, frontend build, and Compose smoke test. Live Gemini verification depends on the deployed model and project quota.

## Deployment

| Service | Configuration |
| --- | --- |
| Vercel | Vite project with root directory `frontend`. Set `VITE_API_BASE_URL` to the Railway HTTPS API origin. |
| Railway API | Build from the repository root with `backend/Dockerfile` selected through `RAILWAY_DOCKERFILE_PATH`. The root build context includes `backend/` and `seed/`. Configure `/api/health` as the readiness check. |
| Railway PostgreSQL | Link the backend's `DATABASE_URL` to the database service over Railway's private network. Configure `CORS_ORIGINS` on the API to allow the Vercel origin. |

Merge feature changes through a pull request after CI passes. On a fresh deployment, verify `/api/health`, then run a fictional brief from the live workspace. [Railway Dockerfile configuration](https://docs.railway.com/builds/dockerfiles)
