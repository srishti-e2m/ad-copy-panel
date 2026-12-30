# Ad Copy Panel

Ad Copy Panel turns a campaign brief into 15 validated Google Ads headlines, a matching description for each, 30 independent critic reviews and five ranked picks. Select an idea to see why it works, copy the finished ad or export the shortlist for Google Ads Editor.

[Sign in](https://ad-copy-panel.vercel.app/sign-in) · [Browse clients](https://ad-copy-panel.vercel.app/clients) · **[Open the live workspace](https://ad-copy-panel.vercel.app/workspace)** · [API documentation](https://ad-copy-panel-production.up.railway.app/docs) · [Backend health](https://ad-copy-panel-production.up.railway.app/api/health)

![Ad Copy Panel homepage with an interactive preview of the four agents](docs/screenshot.png)

## Contents

- [Mentor demo](#mentor-demo)
- [Assignment checklist](#assignment-checklist)
- [Client review and ranking](#client-review-and-ranking)
- [Architecture](#architecture)
- [Stretch goals](#stretch-goals)
- [Run locally](#run-locally)
- [Data model](#data-model)
- [Repository layout](#repository-layout)
- [Verification](#verification)
- [Deployment](#deployment)

## Mentor demo

**Quick preview** — Open [Clients](https://ad-copy-panel.vercel.app/clients) and select **Ananya Rao**. She is a fictional dentist in Pune reviewing Chairside Planner. Select any headline to preview the paired description and both reviews. The public sample is read-only. To save your own work, sign in and create a client.

**Full walkthrough**

1. Open **New campaign** or the [guest workspace](https://ad-copy-panel.vercel.app/workspace). Choose **Chairside Planner** or enter a product, a specific audience and brand rules. Choose **Run panel**.
2. Select **All headlines**. Each of the 15 ideas shows the customer, brand and overall scores. Select one for both critics’ reasons, its description and character counts.
3. Open **Brief & checks → Try over-limit example**. The API rejects 53 characters against the 30-character limit. The same checker appears beside a new brief.
4. Return to **Top 5**. Select a pick to read the moderator’s reason. Star a favourite and open **Starred**. Reload to show that the choice persists.
5. Choose **Copy headline & description** to paste both lines into a document. Separate buttons copy each field for Google Ads. Open **Export CSV** to review all included assets, enter campaign details and download the file.

**AI and demo modes** — With a Gemini key, **Run panel** calls the four agents. **Run demo** uses templates at zero additional model cost. Without a key, **Run panel** runs the demo. Demo campaigns are visibly labelled and use fictional sample reviews. No shared password is stored in the repository.

![Signed-in campaign library showing a recent client campaign and saved work](docs/campaigns.png)

## Assignment checklist

| Mentor requirement | Where to verify |
| --- | --- |
| Four distinct agents | [Versioned prompts](backend/app/prompts/v4.py) and the [moderator prompt](backend/app/prompts/v3.py) |
| At least 15 valid headlines | [Pair validation](backend/app/services/copy_pairs.py) and [character checks](backend/app/models/schemas.py) |
| Customer and brand scores with reasons | [Agent orchestration](backend/app/services/panel.py) verifies one review per headline per critic |
| Five picks with reasons and human favourites | [Ranking policy](backend/app/services/ranking.py), **Top 5** and **Starred** |
| Brief form and review board | [React workspace](frontend/src/main.jsx) and [review screen](frontend/src/board.jsx) |
| FastAPI and PostgreSQL | [API routes](backend/app/api/routes.py), [repository](backend/app/models/repository.py) and [migrations](backend/migrations/) |
| Five fictional briefs and Docker startup | [Sample data](seed/briefs.py), [seed loader](seed/loader.py) and [Compose](docker-compose.yml) |
| GitHub history, documentation and CI | [Merged PRs](https://github.com/srishti-e2m/ad-copy-panel/pulls?q=is%3Apr+is%3Amerged), [decisions](DECISIONS.md), [environment template](.env.example) and [workflow](.github/workflows/ci.yml) |
| Vercel and Railway | [Frontend](https://ad-copy-panel.vercel.app/) and [backend health](https://ad-copy-panel-production.up.railway.app/api/health) |
| Stretch goals | [Matching descriptions and Google Ads Editor export](#stretch-goals) |

The five examples cover a dental calendar, a canvas tote, portfolio reviews, loose-leaf tea and a family cycling class. Each has its own audience and rules, such as no clinical claims, discounts or placement guarantees.

## Client review and ranking

1. Open **Clients → New client**, then **Create first brief**. To organise an existing personal campaign, choose **Add existing**. The campaign selector switches between saved runs. **Edit brief** creates a new campaign on submission and preserves the previous result.
2. Pick **Top 5**, **All headlines**, **Starred** or **Feedback**. **Filters** searches copy and critic reasons, filters by brand status and minimum customer score, and changes sorting. Reset clears the filters within the chosen view.
3. Open **Add feedback** in a client ad preview. Choose **Keep**, **Revise** or **Avoid** and optionally add up to 240 characters. The next AI run for that client sends up to eight examples to Gemini’s writer. Explicit feedback comes first, newest first, then starred ideas from recent boards. The writer gets guidance from those examples and Python excludes exact case-insensitive matches to selected Avoid entries. Keep sensitive information out of notes.
4. Choose **Share → Create review link** to share all current and future boards for that client. Anyone with the link can view and copy the briefs, copy, reviews, stars and picks. Owner notes and editing controls stay private. **Revoke link** blocks future requests. It cannot recall copies already viewed.

### What decides the top five?

**Overall score = (customer score + brand score) ÷ 2**. A customer score of 10 and a brand score of 9 give 9.5 out of 10. This is an editorial rating. It cannot predict click-through rate.

1. FastAPI excludes every headline that fails the brand check. A high numeric score cannot override a violation.
2. Python finds the fifth-highest eligible score. Every headline above it must be picked. The moderator gets those headlines and everyone tied at the cutoff.
3. The moderator chooses among ties for specificity and variety and gives a reason for each pick. Python verifies the five IDs and sorts by descending score, preserving moderator order within ties.
4. Select **All headlines → Filters**. **Moderator rank** pins the picks first. **Overall score** sorts all ideas, including those flagged by the brand manager. Stars, filters and sorting never change the saved picks.

Demo boards use the same arithmetic, with new angles then draft order breaking ties. Custom templates require manual brand review. Older saved boards keep their original decisions and display scores for comparison.

![Ananya Rao’s campaign showing five ranked ideas, both reviews and a copyable ad preview](docs/review.png)

[View the mobile layout](docs/mobile.png)

**Fallback.** A truncated model response or failed AI run returns an error without saving a partial board. For a panel error or timeout, choose **Run demo** to create a labelled demo board without another Gemini call. Templates ignore feedback and need manual brand review. Earlier AI requests may already have consumed tokens. The writer gets up to three attempts. The writer and moderator each have a 4,096 output-token cap per request and the critics each have 6,144. The entire panel has a 115-second deadline.

## Architecture

```mermaid
flowchart LR
    Browser["Browser<br/>Brief, review board, favourites"] <-->|"HTTPS and JSON"| FrontAPI["FastAPI on Railway<br/>Validation, orchestration, sessions"]
    Vercel["Vercel<br/>React and Vite bundle"] -->|"Serves app"| Browser
    FrontAPI <-->|"HTTPX over HTTPS"| Gemini["Gemini API<br/>Four versioned agent prompts"]
    FrontAPI <-->|"psycopg via private network"| PG["PostgreSQL on Railway<br/>Boards, scores, picks, accounts"]
```

| Agent | Role | Output |
| --- | --- | --- |
| Copywriter | Drafts search headlines and descriptions from the campaign brief | Candidate copy |
| Customer persona | Judges relevance and click appeal as the buyer described in the brief | A 1–10 score and reason per headline |
| Brand manager | Reviews voice, brand rules, and unsupported claims | A 1–10 score, reason, and compliance flag per headline |
| Moderator | Confirms the highest eligible scores, resolves ties and explains each pick | Five ranked headline IDs with reasons |

FastAPI validates the writer's drafts before it sends 15 unique headlines to both critics concurrently. Python trims and normalizes the text, counts wide characters as two, and rejects duplicate or over-limit headlines. Both lines must pass brand review. The moderator receives the candidates at or above the fifth-place cutoff. The API verifies review coverage and shortlist IDs, then commits the complete board in one PostgreSQL transaction.

Guests can open unlisted board links. Signed-in users can open their private saved boards from **Campaigns**. The API checks ownership for private boards before returning them, changing favourites, or exporting CSV. The browser uses the public API origin. Gemini and PostgreSQL credentials stay in the backend environment.

See [DECISIONS.md](DECISIONS.md) for design trade-offs and implementation limits. [Google Ads responsive search ad limits](https://support.google.com/google-ads/answer/7684791)

## Stretch goals

| Goal | What ships | Where to try it |
| --- | --- | --- |
| Ad descriptions | Each new headline has a distinct description. Python checks both character limits and removes duplicate pairs before review. | Select a headline in the list and use the preview’s copy buttons. |
| Google Ads Editor export | A responsive search ad CSV includes the five shortlisted headlines and the descriptions from the first four picks. | Open **Export CSV → Review included copy**, enter the campaign, ad group and final URL, then download. |

Google can mix assets. One responsive search ad allows up to four descriptions, so the fifth remains separately copyable. Older campaigns still offer the original shared descriptions. Run a new brief for individual pairs. [Google Ads limits](https://support.google.com/google-ads/answer/7684791)

Import the CSV into Google Ads Editor, check the column mapping, and preview the ad before publishing. The app also includes an interactive agent preview, collapsible workspace sections, and a reduced-motion switch. [Google Ads Editor CSV guidance](https://support.google.com/google-ads/editor/answer/56368)

## Run locally

Start Docker Desktop or Docker Engine, then run from the repository root:

```sh
docker compose up --build
```

- [Homepage](http://localhost:8080) and [workspace](http://localhost:8080/workspace)
- [FastAPI Swagger UI](http://localhost:8000/docs)

Compose starts Nginx, FastAPI, and PostgreSQL. Startup applies migrations and loads five fictional sample boards. The database volume keeps boards and favourites across restarts.

The default model is [Gemini 3.1 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite). For live agents locally, copy `.env.example` to `.env`, add a Gemini key, and rerun Compose. Leave the key empty to run in demo mode. Check that the configured model is available to the Google AI Studio project that owns the key. [Google AI Studio API keys](https://aistudio.google.com/app/apikey)

### Environment variable names

| Runtime | Variables |
| --- | --- |
| Docker Compose | `GEMINI_API_KEY`, `GEMINI_MODEL`, `FRONTEND_PORT`, `BACKEND_PORT` |
| Railway backend | `GEMINI_API_KEY`, `GEMINI_MODEL`, `DATABASE_URL`, `CORS_ORIGINS`, `RAILWAY_DOCKERFILE_PATH`, `PORT` |
| Vercel frontend | `VITE_API_BASE_URL` |

## Data model

| Table | Purpose |
| --- | --- |
| `briefs` | Campaign inputs, owner when signed in, run mode, ranking method, descriptions, and rejected drafts |
| `headlines` | Headline text, checked count, paired description and favourite state |
| `scores` | Customer and brand scores and reasons, plus the brand compliance flag |
| `shortlists` | Moderator rank and reason for each selection |
| `clients` | Owner, client name and optional revocable sharing key. A brief can belong to one client under the same owner |
| `headline_feedback` | One editable verdict and note per client headline |
| `accounts`, `account_sessions`, `auth_attempts` | Password hashes, expiring session digests, and authentication attempt limits |
| `schema_migrations` | Applied migration filenames |

Each headline is identified by `(brief_id, id)`. Critic reviews and shortlist selections reference that same key. See the [initial schema](backend/migrations/001_initial.sql) and [accounts migration](backend/migrations/002_accounts.sql), plus the [client review migration](backend/migrations/003_client_review.sql) [ranking migration](backend/migrations/004_ranking_method.sql) and [paired descriptions](backend/migrations/005_ad_descriptions.sql).

## Repository layout

```text
frontend/                 React/Vite app and Dockerfile
  tests/                  Chrome workflow with Playwright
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

To test the interface with Compose running in demo mode, run these commands from the repository root. The browser test creates a temporary test account on the local stack. It covers account creation, the example client, new campaigns, copy actions, filters, stars, feedback, CSV, mobile review, revoking a link and simulated provider failure.

```sh
cd frontend
npm ci
npm run build
npx playwright-core install chromium
npm run test:browser
```

Alternatively, set `CHROME_PATH` to an installed Chrome executable. For a custom local port, set `APP_ORIGIN`. [GitHub Actions](https://github.com/srishti-e2m/ad-copy-panel/actions) runs unit tests, the frontend build, Compose smoke tests and the browser workflow. Unit tests mock Gemini. A real model run and a Google Ads Editor import are separate release checks.

## Deployment

| Service | Configuration |
| --- | --- |
| Vercel | Vite project with root directory `frontend`. Set `VITE_API_BASE_URL` to the Railway HTTPS API origin. |
| Railway API | Build from the repository root with `backend/Dockerfile` selected through `RAILWAY_DOCKERFILE_PATH`. The root build context includes `backend/` and `seed/`. Configure `/api/health` as the readiness check. |
| Railway PostgreSQL | Link the backend's `DATABASE_URL` to the database service over Railway's private network. Configure `CORS_ORIGINS` on the API to allow the Vercel origin. |

After deployment, verify `/api/health` and run a **new** fictional brief in AI mode. Check all 15 headline and description pairs, the five ranked picks, saved stars and the downloaded CSV. Preview the import in Google Ads Editor before publishing. [Railway Dockerfile configuration](https://docs.railway.com/builds/dockerfiles)
