# LexDocket — Bombay High Court Motor Vehicles Act pilot

A deployable legal research workspace: advocate chatbot, administrator-managed access, public AWS judgment ingestion, page-level citations, hybrid dense and sparse retrieval, and a durable incremental indexing pipeline.

**This is a pilot, not a complete or certified legal database.** No judgments are bundled, and deployment requires one-time service provisioning. The system does not provide legal advice, check all subsequent treatment, or certify the authority of a precedent. It is restricted to the Bombay High Court (all available dataset benches) and the Motor Vehicles Act, 1988, including relevant accidents/compensation disputes. No fabricated sample cases or pre-populated research answers are included.

## 1. Architecture and costs

| Component | Implementation | Plan/cost |
|---|---|---|
| Web UI + API | HTML/CSS/JS, Node.js serverless function | Vercel Hobby for personal/non-commercial evaluation only |
| Identity, users and operations | Supabase Auth and PostgreSQL | Supabase Free; subject to storage, inactivity and other quotas |
| Vector and passage storage | Qdrant Cloud, named dense 512-d and sparse lexical vectors, disk-backed payload | Free cluster, currently 1 GB RAM / 4 GB disk; usage limits apply |
| Source judgments | Dattam Labs public AWS S3 dataset | No AWS account or AWS credentials required |
| Embeddings and response generation | OpenAI text-embedding-3-small (512 dimensions), gpt-4o-mini | API usage is separately billed; ChatGPT subscription does not cover it |
| Bulk worker | GitHub Actions or local Python 3.12 | GitHub quotas apply; local execution avoids hosted runner usage |
| Official statute snapshot | India Code PDF | Public source; verify current version, commencement dates and amendments |

The free-tier vector budget defaults to 75,000 passages, **not 75,000 cases** nor a guarantee that the cluster can fit that many. A large corpus will hit memory/disk or API limits. Start with one year, measure Qdrant usage, adjust the configured cap down if needed, then expand. Do not assume the complete Bombay corpus fits a free cluster. Each scan processes all available partitions for selected years; it indexes only documents matching the rule-based relevance filter. OCR failures and missing metadata are flagged. The dataset's date coverage and source update cadence can vary.

Vercel's Hobby plan is personal/non-commercial only. Do not deploy it under Hobby for actual commercial legal practice. Review the current plan terms before making it available to a firm. This design avoids bulk archive downloads on Vercel: those happen on the dedicated worker.

Dataflow:
```
Advocate -> Vercel UI/API -> Supabase Auth + roles
                        -> OpenAI query embedding
                        -> Qdrant dense + lexical candidate retrieval
                        -> reciprocal rank fusion / document cap
                        -> OpenAI evidence-bound answer
                        -> numbered PDF page citations

Administrator -> Vercel API -> Supabase durable job
                            -> GitHub workflow dispatch
AWS public S3 -> Python worker -> extract PDF / OCR / relevance screen
                -> OpenAI embeddings -> Qdrant upsert
                -> Supabase checkpoint, status, counters, review queue
```

## 2. Deploy in order

The current Vercel deployment uses Gemini and Upstash Vector. Set `GEMINI_API_KEY` as a server-only Production secret. `GEMINI_CHAT_MODEL` defaults to `gemini-3.5-flash-lite`. Use an Upstash dense index with 512 dimensions and cosine similarity. The Vercel Marketplace connection supplies `UPSTASH_VECTOR_REST_URL` and the tokens. The web app uses the read-only token when present. The worker uses `UPSTASH_VECTOR_REST_TOKEN` for updates.

For ingestion with this setup, supply the worker with the Supabase credentials, `GEMINI_API_KEY`, `UPSTASH_VECTOR_REST_URL`, and `UPSTASH_VECTOR_REST_TOKEN`. The worker and chatbot use `gemini-embedding-2`. Reindex any existing corpus when switching embedding models. The Qdrant and OpenAI setup in the following sections remains available for existing deployments.

### A. Create a private GitHub repository

Extract this ZIP. Upload the **contents** of the LexDocket-Vercel folder (including hidden .github directory) to a GitHub repo on the main branch. Do not upload .env or real keys. If using Git:

```bash
git init
git add .
git commit -m "Initial LexDocket pilot"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

### B. Supabase

1. Create a Free project at https://supabase.com/dashboard.
2. Open SQL Editor, paste and run all of supabase/schema.sql. It creates tables, RLS, RPCs, and indexes. No browser client is allowed to read them directly.
3. Under Authentication > Users, create a confirmed email/password user for yourself (use a strong unique password).
4. In SQL Editor run the following, replacing the email with that exact account:
```sql
insert into public.profiles(id,email,role)
select id,email,'admin' from auth.users where email='your-email@example.com'
on conflict(id) do update set role='admin',active=true;
```
5. Verify one admin: `select email, role, active from public.profiles;`
6. Obtain project URL and the backend service-role key from Project Settings / API keys. Use the legacy service_role JWT key (not the publishable or anon key). Keep it server-only.
7. Disable public signups in Authentication settings. Users are provisioned by admin. No public registration UI is included.

### C. Qdrant

1. At https://cloud.qdrant.io/ create a free cluster. Choose a nearby available region if possible.
2. Copy the cluster HTTPS URL and API key. Do not share the key in frontend code.
3. The worker creates the collection `lexdocket_mva_bhc_v1` automatically on first run. You do not need to manually create a collection. If an incompatible collection already exists, choose a fresh collection name and set it in both Vercel and the workflow.
4. In Qdrant console monitor points, RAM and disk. The app's internal cap is only a safeguard, not a storage entitlement.

### D. OpenAI API

1. Create an API project and key at https://platform.openai.com/.
2. Configure billing/usage alerts and limits for your project according to your acceptable spending.
3. Use the same key/model for indexing and querying. The embedding model is fixed to text-embedding-3-small, 512 dimensions. Changing it requires a fresh collection and reindex.
4. The default chat model is gpt-4o-mini. Override OPENAI_CHAT_MODEL if your project uses a compatible Chat Completions model.

No confidential case facts should be submitted without reviewing provider data processing, professional confidentiality, consent and applicable obligations. The pilot UI requires confirmation of anonymisation. It does not persist research prompts or answers to the application database; OpenAI, infrastructure, or browser behaviour is governed by their own controls.

### E. GitHub Actions bulk ingestion

Go to your GitHub repository > Settings > Secrets and variables > Actions > New repository secret. Add:

- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- QDRANT_URL
- QDRANT_API_KEY
- OPENAI_API_KEY

The workflow (.github/workflows/ingest.yml) is already included. Enable Actions. It installs PDF/OCR dependencies and invokes worker/ingest.py. It also checks for queued jobs daily; it does not create scans on its own. If paused because of time/capacity, an administrator must resume deliberately. To trigger from Vercel, create a fine-grained GitHub personal access token with access to **only this repository**, Actions read/write permission, and set an expiry. The dispatch call does not need source write access.

If you do not want to use GitHub Actions, use the local worker instructions below. You can queue a job even if dispatch is unavailable, then execute the worker locally.

### F. Vercel

1. Go to https://vercel.com/new, import the GitHub repository.
2. Framework preset: Other. Root directory: repository root. No build command or install dependencies required (native fetch and Node built-ins only). Output directory public is set in vercel.json.
3. Add production environment variables:

| Name | Value |
|---|---|
| SUPABASE_URL | Same as GitHub secret |
| SUPABASE_SERVICE_ROLE_KEY | Same as GitHub secret |
| QDRANT_URL | Same as GitHub secret |
| QDRANT_API_KEY | Same as GitHub secret |
| QDRANT_COLLECTION | lexdocket_mva_bhc_v1 |
| OPENAI_API_KEY | Same as GitHub secret |
| OPENAI_CHAT_MODEL | gpt-4o-mini |
| GITHUB_REPO | YOUR_USERNAME/YOUR_REPO |
| GITHUB_TOKEN | Fine-grained Actions token |
| GITHUB_REF | main |

4. Deploy. Open the assigned Vercel URL, sign in using the bootstrap admin.
5. Do not place environment values in public/ or source control. Redeploy after environment changes.

### G. First ingestion and acceptance

1. Administration > Corpus ingestion. Enter 2024 to 2024 as a starting point (choose any available year).
2. Queue scan. If dispatch fails, go to GitHub Actions > LexDocket ingestion > Run workflow. It claims the queued job.
3. Observe status and scanned/matched/points counters on the admin page (Refresh). On a fresh collection, this can take a while because PDFs must be scanned. It runs for about 40 minutes per invocation, then pauses for an admin to resume, retaining checkpoints.
4. Check Qdrant console for actual points. Review extraction failures and missing metadata. An index of zero points is not a working legal corpus.
5. Create an advocate account with an initial unique 12+ character password and share it securely. Ask the advocate to change the password immediately.
6. Sign in as the advocate in a separate window. Verify only Case research is visible. Research your chosen issue, e.g. “Find judgments on the insurer’s liability where a driving licence breach is alleged.” Inspect each original judgment and its PDF page. Do not assume that a case returned is relevant or authoritative.
7. Test out-of-scope and unsupported questions, user disabling, empty results, and a resumable scan before expanding.
8. For future AWS updates, queue another scan for the desired years. The worker skips unchanged completed tar archives using the AWS ETag, resumes partially processed archives by member ordinal, and uses stable vector IDs. New/changed archives are reprocessed. It does not automatically reconcile source deletions or remove all stale previously indexed material; a new collection/rebuild is needed for a full refresh.

## 3. Optional local worker (Windows)

Install Python 3.12 and Tesseract OCR (with eng, hin, mar data) if OCR is enabled. Create a copy of .env.example named .env in the repo root and add required credentials. Do not commit it.

```cmd
py -3.12 -m venv .venv
.venv\Scripts\activate
pip install -r worker\requirements.txt
python worker\ingest.py
```
If Tesseract data is unavailable, set ENABLE_OCR=0 in .env, and understand scanned documents will be queued for review instead. A local worker must run from the repository root. Do not run a local worker at the same time as the GitHub worker. The database lease and GitHub concurrency reduce accidental overlap; a stalled worker can be reclaimed after lease expiry. Avoid stopping mid-write, which can temporarily leave a partial document in the index until resumed.

Optional .env worker settings:
```
ENABLE_OCR=1
WORKER_MINUTES=40
MAX_INDEX_POINTS=75000
```

## 4. Corpus and indexing details

Source bucket **s3://indian-high-court-judgments**, region ap-south-1, court code **27_1**. Worker lists only `data/tar/year=YYYY/court=27_1/` and obtains available archives across all benches. Reads corresponding `metadata/parquet/year=YYYY/court=27_1/bench=BENCH/metadata.parquet`. PDF filename is matched with metadata pdf_link basename; when unavailable, source filename is used and review flagged. Public PDF URLs are built from the published partition and member basename; availability is not individually validated. Users must verify links against official sources as necessary.

Each page is extracted separately with PyMuPDF. Low-text pages use optional Tesseract OCR. Explicit Motor Vehicles Act and MACT-related English/Hindi/Marathi patterns screen documents for indexing. This rule is deliberately broad, not a reliable legal classifier: related cases may be missed, some matches incidental, and references to older statutes may be present. Entire matched PDF text is chunked page by page with overlaps; this helps distinguish the facts and actual holdings from isolated Act mentions. Source metadata, page, PDF path, content hash and vectors are stored. The worker attempts the official India Code Act PDF separately, with an explicit statute label.

Document identity uses CNR + decision date + order number when available; otherwise exact PDF source key. Stable UUIDs use identity, SHA256 PDF version and chunk ordinal; changed versions are deleted after replacement points are written. Duplicate orders lacking matching metadata can remain. Completed archive checkpoints persist; new/changed ETags replay. Errors that prevented extraction or OCR go to the admin review queue. The review button acknowledges only, not corrects or manually ingests a judgment. For corrections, adjust the worker and re-scan using SQL checkpoint reset or rebuild in a fresh collection. No direct arbitrary PDF upload or scraping of court portals is enabled.

## 5. RAG behaviour and legal quality

Research combines dated, source-linked legislation and judgment summaries in `lib/authorities.mjs` with the ingested Bombay High Court judgments. The decision-year filter uses a verified judgment date, while the archive year remains part of the source address. Undated judgments are omitted from a decision-year search. The older statute snapshot is excluded from answer retrieval.

The answer uses separately cited propositions. A second model pass checks each proposition against its cited evidence before display. Partial answers identify open facts or authority. If generation or review fails, linked source summaries can still be read on their own. These checks are automated. A lawyer must verify the operative version and current treatment of authority before relying on a conclusion.

For selected recurring issues, the fallback supplies conditional research notes linked to the applicable primary authorities. The two Bombay High Court PDFs in `public/sources/` are unmodified copies from the Dattam Labs Indian High Court Judgments dataset (AWS Open Data, CC BY 4.0). They keep the cited pages accessible when individual AWS PDF links fail.

Search runs only over the pilot scope filter, with optional exact year and source bench code. Dense semantic retrieval and hashed lexical token retrieval (not calibrated BM25) are fused by reciprocal rank; the context limits to 12 passages and at most three per document. Year/bench filters select cases, excluding the unfiltered Act snapshot. Source references include available title, CNR, date, bench, PDF page and evidence excerpt. Sources remain visible even when the answer is refused as insufficient. Select the follow-up checkbox to send the previous question; conversation history is only held in browser memory until logout/new research/reload.

The model receives retrieved excerpts as untrusted data, not instructions, and is required to cite [S#] references. The server checks the existence and range of citation IDs and discards answers with missing or invalid IDs. This is **not** semantic verification that a cited excerpt proves the claim. Review original orders; distinguish binding holdings, obiter, interim orders, fact-specific decisions, amended provisions, and later treatment. The app deliberately doesn't claim completeness, good-law status, legal advice or official affiliation.

Suggested lawyer acceptance test: build an evaluation set of 20–50 real questions and gold judgments, including negative/contrary cases, amendment timing and non-MVA questions. Measure recall@12, source validity, citation entailment and answer abstention manually. Before real client use, introduce a citator, editorial review, security and confidentiality assessment, backup/restore and monitoring, access audits, stronger MFA/session lifecycle, robust OCR, budget enforcement, and a production hosting plan.

## 6. Tests and file map

```bash
npm test
python -m unittest discover -s tests -p 'test_*.py'
python -m py_compile worker/*.py
node --check public/app.js
```

The included tests are local unit/mocked API tests, not live-provider integration tests. No keys, live deployment or indexed judgments were supplied during development. No end-to-end production validation or legal gold-set benchmark has been completed. Follow acceptance steps before relying on results.

- public/: responsive login, case research, source cards and admin console
- api/index.js: authenticated actions and research orchestration
- lib/: provider REST integrations, retrieval & citation helpers
- worker/: standalone PDF/parquet/archive processing and indexing
- supabase/schema.sql: profiles, jobs, archive checkpoints, review, activity, secure RPCs
- .github/workflows/ingest.yml: on-demand runner and daily queued-job check
- tests/: local Node and Python tests

## 7. References and attribution

- AWS Registry of Open Data: https://registry.opendata.aws/indian-high-court-judgments/
- Dataset documentation: https://github.com/vanga/indian-high-court-judgments/blob/main/opendata/docs/dataset.md
- Dataset provider: Dattam Labs, judgments sourced from eCourts. CC BY 4.0: https://creativecommons.org/licenses/by/4.0/ . This project extracts, chunks and embeds the source materials.
- Motor Vehicles Act, 1988: https://www.indiacode.nic.in/indiacode/handle/123456789/1798
- Vercel Hobby terms: https://vercel.com/legal/terms
- Qdrant Cloud: https://qdrant.tech/cloud/
- Supabase pricing: https://supabase.com/pricing
