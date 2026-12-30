# Project decisions

## 1. What I built

Ad Copy Panel turns a brief into 15 Google Ads headlines, two independent critiques, and a ranked shortlist of five.
The review board supports stars, character-limit checks, descriptions and CSV export.

## 2. Why this approach

React renders the brief and board from server state. FastAPI manages the workflow, and PostgreSQL preserves the full result in one transaction. I considered one model prompt for the whole workflow. Separate prompts let each critic score from its own perspective and let code validate drafts before anyone reviews them.

## 3. Data model

An account can have multiple clients. A composite foreign key keeps each assigned board with its owner. Feedback is keyed by board and headline so a reviewer can update a verdict. A brief has many headlines. Each headline has one score per critic and at most one shortlist position. Score and shortlist rows reference the composite headline key. Descriptions and rejected drafts are snapshots attached to the brief. A numbered SQL migration creates the schema, and startup loads the fictional examples once.

## 4. Where AI is used and how

Gemini drafts copy at temperature 0.85, scores as the customer at 0.2 and the brand manager at 0.1, and shortlists at 0.2. The critics run concurrently. Python counts characters, removes duplicate drafts, checks that both critics score every headline, and verifies that all five picks exist and passed brand review. Prompt v2 extends the v1 writer with up to eight examples per client, prioritising explicit feedback over stars. Only the writer sees this context, keeping critic scores independent of reviewer preferences. Filter and sort controls leave the moderator’s order intact.

The v3 moderator receives all brand-approved headlines at or above fifth place. The API uses equal weights because the mentor brief values both perspectives and we have no campaign evidence to justify favouring either. A hard brand check prevents a high customer score from offsetting a violation. Scores determine the order. The moderator breaks ties using specificity and variety and explains the picks. This makes the ranking easy to audit, with the trade-off that similar high-scoring headlines can both qualify. The score measures critic opinion. Testing real ads would be necessary to validate click performance.

The server derives overall scores from the two stored ratings. Migration 004 records which policy selected each shortlist. The seed loader refreshes only the five public samples in place. Existing user boards keep their picks, reasons and exports.

## 5. How I handled messy input

Required fields are trimmed and length-limited. Drafts are NFC-normalized and checked for single-line printable content and character limits. Case-insensitive duplicates are dropped. The writer gets three attempts. Unparseable responses, missing scores, and invalid shortlist picks fail before a board is saved. A panel run has a 115-second deadline. The brief form takes text fields.

## 6. Architecture and deployment

Docker Compose runs React behind Nginx, FastAPI, and PostgreSQL. Nginx proxies local API requests. The production targets are Vercel for the Vite build and Railway for FastAPI and PostgreSQL. The backend keeps its database URL and Gemini key server-side.

## 7. Cost and limits

Output caps are 4,096 tokens per writer attempt, 6,144 per critic and 4,096 for the moderator. The ceilings add up to 20,480 for four calls or 28,672 with two extra writer attempts. These exclude inputs and are upper bounds on requested output. MAX_TOKENS stops the run before parsing. The user can explicitly switch to templates after a failure. Seeded demo mode makes zero model calls. A successful live run usually makes four Gemini requests or up to six if the writer retries. Eligible free-tier usage has no per-run charge. Paid cost depends on model input and output tokens. Request or daily quota can run out first because each brief makes several calls and both critics run in parallel. The backend allows two live panel runs per process. [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) · [Gemini rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)

## 8. What I skipped and what I’d add next

Accounts use Argon2id password hashes and opaque server-side sessions that expire after 12 hours. Private boards require ownership. An owner can enable one revocable, read-only link per client covering all their boards. The key travels in a URL fragment and a POST body. The shared response excludes feedback notes. Guests can still share unlisted board links. Email verification, password reset and social sign-in are outside this demo. The browser keeps its session token in tab-scoped storage so the Vercel frontend can authenticate to Railway. Interface transitions respect the operating system setting and an in-app motion toggle. [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [W3C reduced motion guidance](https://www.w3.org/WAI/WCAG22/Techniques/css/C39)

## 9. Demo steps and what happened in each

1. Opened the fictional Chairside Planner brief and viewed 15 headlines.
2. Reviewed the customer and brand scores and their reasons. Toggled a favourite and used the Starred filter.
3. Tried the over-limit example. Its 53-character count exceeded the maximum of 30.
4. Compared the five overall scores with the component ratings and checked the exported headline order.

The README screenshot shows the homepage and its example panel. Live AI output depends on the configured Gemini project and quota.
