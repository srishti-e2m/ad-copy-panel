# Design decisions

## Four model calls with distinct responsibilities

The writer drafts copy at temperature 0.85. After server-side validation, the customer and brand critics run concurrently at 0.2 and 0.1. The moderator runs at 0.2 and sees only headlines the brand manager marked compliant. Roles and scoring rubrics live in `backend/app/prompts.py`. Criteria and prose remain model judgments.

## Validation and failure behavior

The server trims and NFC-normalizes text, counts East Asian wide and full-width characters as two, and rejects empty, multiline, and over-limit assets. The writer gets up to three attempts to supply 15 unique headlines and at least two descriptions. Critic IDs must cover every headline exactly once. Moderator picks must be five unique eligible IDs. Invalid provider responses produce a visible error before any new board is stored.

## Storage

PostgreSQL stores briefs, headlines, individual scores and ordered shortlist picks in separate tables. A board is committed in one transaction. The brief stores description and rejected-draft snapshots as JSONB. Stars are explicit PostgreSQL updates and survive a reload. Startup applies the initial schema and seeds five example boards in one locked transaction. Boards are identified by unlisted UUIDs, and access and stars are shared with anyone who has the board link.

## Demo and AI mode

Compose starts in demo mode when the API key is empty. Seed boards are deterministic examples. Custom demo briefs get template copy and heuristic feedback with a visible label. Custom rules receive model review when AI mode is enabled. Descriptions are checked for length and are available for manual brand review.

## Hosting

The frontend uses static HTML, CSS and JavaScript. Nginx proxies API calls in Compose. Vercel builds a static bundle with the Railway API origin in a public config file. Railway hosts the API and a managed PostgreSQL instance. A two-run per-process concurrency cap keeps the classroom demo responsive. The demo assumes fictional input and open link access.
