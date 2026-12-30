# Ad Copy Panel

A multi-agent workspace for drafting and reviewing Google Ads responsive search copy. The copywriter produces 15 distinct headlines. A customer persona and a brand manager each score every valid headline, and a moderator selects five with reasons. You can star ideas, check a headline's length, and export the shortlist and descriptions.

## Start locally

Requirements are Docker Desktop or Docker Engine with Compose v2. At the repository root:

```sh
docker compose up --build
```

Open the board at [http://localhost:8080](http://localhost:8080). FastAPI Swagger is at [http://localhost:8000/docs](http://localhost:8000/docs). PostgreSQL creates and loads five fictional example boards on first startup. The database volume preserves boards and stars.

To enable the model agents, copy `.env.example` to `.env` and add your `GEMINI_API_KEY`. Create the key in [Google AI Studio](https://aistudio.google.com/app/apikey). Keep it server-side and confirm model access and quota in [AI Studio rate limits](https://aistudio.google.com/docs/rate-limits). Restart with `docker compose up --build`. The default model is `gemini-3.5-flash-lite`. If you override it, use a Gemini model available to your project that supports JSON output. The top bar shows the active mode. The preloaded example boards always show sample reviews until you run a new board.

## Mentor demo

1. Select **Chairside Planner** or enter a new brief. Click **Run panel**. With an API key, the two critics respond to the specific audience and brand rules in the brief.
2. Scroll to **Headline board** for all 15 headlines and both scores and reasons. Star an option and click **Starred** to find it. Reload the generated board to see that the star persists.
3. Click **Try over-limit example** in **Character check**. The same server function used for drafts rejects the example. Open **Rejected drafts** to see any drafts that failed checks during the run.
4. Show **Final shortlist** and read the moderator’s reason for each of the five selections.
5. Optional: open **Ad descriptions** or **Export shortlist CSV**. Enter an existing campaign, ad group, and real final URL. Import the CSV into Google Ads Editor, confirm the column mapping, and preview the draft ad before posting changes.

Google Ads limits are 30 characters for headlines and 90 for descriptions. See [responsive search ad requirements](https://support.google.com/google-ads/answer/7684791) and [Google Ads Editor CSV guidance](https://support.google.com/google-ads/editor/answer/56368).

## Deploy

1. Push the repository to GitHub. Open a pull request from `feature/ad-copy-panel` into `main` and merge it after CI passes.
2. In Railway, create a project, add PostgreSQL, and deploy a service from GitHub with root directory `/backend`. Use `/backend/railway.json` as the config file path if configuring it explicitly. Railway builds the Dockerfile and the service listens on its injected `PORT`.
3. In the backend service, set `DATABASE_URL` to `${{Postgres.DATABASE_URL}}` (use your database service's actual name). Set `GEMINI_API_KEY` and optionally `GEMINI_MODEL`. Generate a public domain in Railway and verify `/api/health`.
4. Import the GitHub repo into Vercel with root directory `frontend` and the **Other** framework preset. Set `PUBLIC_API_BASE_URL` to your Railway service's HTTPS origin. The build command and output directory are in `frontend/vercel.json`.
5. Set Railway's `CORS_ORIGINS` to the production Vercel HTTPS origin, with no trailing slash. Separate multiple explicitly allowed origins with commas. Reload the Vercel site after Railway redeploys and run the mentor demo against the live deployment.

Provider guides are available for [Railway FastAPI deployment](https://railway.com/guides/fastapi) and [Vercel Git deployment](https://vercel.com/docs/git).

## Verification

```sh
cd backend
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
cd ..
python backend/tests/smoke.py
```

Run the smoke test against a Compose stack in demo mode. CI runs the unit tests, frontend build, and end-to-end Compose smoke test without credentials. See [DECISIONS.md](DECISIONS.md) for agent behavior, persistence and hosting choices.
