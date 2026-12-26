from datetime import date

from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    supabase_url: str
    supabase_anon_key: str
    supabase_service_role_key: str
    supabase_jwt_secret: str
    # The API's own login: reads and writes the app's tables and nothing else
    # (the kripax_api role, migration 043).
    database_url: str
    # The login the deploy's migration step (app.migrate) uses: changing the
    # schema needs the database owner, postgres. Unset, migrations use
    # database_url.
    migration_database_url: str = ""
    openai_api_key: str = ""
    openai_max_output_tokens: int = 16384
    # Models: gpt-6-luna for every step (the user, 2026-12-19, ending the
    # gpt-6.1-terra trial of 2026-12-17). The trial found no clear quality
    # gain from Terra at ten times the price: one tailor of a 21-point
    # résumé, gpt-6.1-terra ~$0.08 / 98-125s, gpt-6-luna $0.008 / 83s.
    # Measured 2026-12-09 on a 23-point résumé, one tailor: gpt-6-luna
    # $0.0096 / 46s, gpt-4.1-mini + gpt-4o-mini $0.018 / 51s, gpt-6.2-sol
    # ~$0.19, gpt-5.6-sol $0.54. On the tailoring evals luna kept every
    # concrete detail, padded no more than 6.2-sol and had 4% of rewrites
    # reverted by the fact-lock (4.1-mini: 21%).
    #
    # Renamed from openai_model_fast / openai_model_premium on purpose: those
    # names were set in deploy environments (OPENAI_MODEL_FAST=gpt-4o-mini,
    # OPENAI_MODEL_PREMIUM=gpt-4.1-mini, copied from an old .env.example), so
    # production ran 2025 models whatever the defaults here said. Old
    # variables are now ignored; set OPENAI_MODEL_LIGHT / OPENAI_MODEL_MAIN
    # only to override on purpose.
    #
    # The tiers stay apart so one step can move on its own later.
    # "fast" and "pro" tiers: parsing an uploaded résumé, tidying notes,
    # cover letters, the Builder's generator.
    openai_model_light: str = "gpt-6-luna"
    # "premium" tier: JD analysis and its semantic check, every tailoring
    # call (planner, writer, gap filler, number questions, summary, point
    # rewrites).
    openai_model_main: str = "gpt-6-luna"
    # The "standard" tier: interview answers and follow-ups.
    openai_model_standard: str = "gpt-6-luna"
    # "questions" tier: writing an interview question set, and nothing else
    # (the user, 2026-12-26). About $0.02 a set, against $0.002 on luna.
    openai_model_questions: str = "gpt-6.2-sol"
    # Company intel with live web search (Agent 0), cached per company.
    openai_model_research: str = "gpt-6-luna"
    # Site-wide ceiling on OpenAI spend per UTC day (USD), priced from
    # ai_usage_events — see app.core.ai_budget. AI features pause once it's
    # reached. 0 turns it off. The busiest day so far (2026-10-11) was ~$0.19.
    # $50 from 2026-12-19 (the user), ahead of live payments: at $10 a busy
    # day could pause AI for paying customers too.
    ai_daily_spend_limit_usd: float = 50.0
    # Site-wide cap on AI actions (tailor, analyze, rewrite…) started per
    # minute, across every user — so a swarm of accounts can't saturate the
    # OpenAI quota and stall the site for everyone. Checked before anything
    # is charged. The busiest minute so far (2026-09-16) had 2 actions.
    ai_global_requests_per_minute: int = 60
    # Site-wide cap on OpenAI calls in flight at the same moment (the user,
    # 2026-12-19). The per-minute cap above counts actions started; one
    # tailor is several parallel calls of up to a minute or more each, so a
    # burst could still run into OpenAI's own requests/tokens per minute.
    # Past this many, a call waits for a free slot (app.services.ai_engine.
    # openai_provider); after openai_slot_wait_seconds it gives up with
    # "busy, try again", and the action's credits are refunded. One uvicorn
    # process is the whole API, so this count is site-wide; with more
    # instances it multiplies by their number. Size it below the OpenAI
    # account's limits for the model.
    openai_max_concurrent_calls: int = 12
    openai_slot_wait_seconds: float = 60.0
    # Where rate-limit counters live. "memory://" (one process; they reset on
    # deploy) is right for today's single uvicorn process. Before running
    # more than one instance, point this at a shared store — e.g.
    # "redis://host:6379" (and add the `redis` package) — or each instance
    # counts on its own and every limit multiplies by the instance count.
    rate_limit_storage_uri: str = "memory://"
    cors_extra_origins: str = ""  # comma-separated additional allowed origins
    # A regex for preview deployments' origins, e.g.
    # https://kripax-[a-z0-9-]+-inframiq\.vercel\.app — empty allows none.
    # Never a bare *.vercel.app: anyone can host a site there.
    cors_origin_regex: str = ""
    # /docs, /redoc and /openapi.json map every endpoint. Off unless asked for
    # (set ENABLE_API_DOCS=true locally).
    enable_api_docs: bool = False
    # Razorpay (Premium payments, app.routers.billing). The key id is public
    # (Checkout needs it); the key secret and the webhook secret never leave
    # the server. Unset, purchases answer 503 and nothing else changes.
    # Test keys (rzp_test_...) until the go-live checklist is done.
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""
    # Who may check out while the key is a TEST key (comma-separated sign-in
    # emails). A test payment moves no money but would add real Premium, so
    # with test keys nobody else can buy, and nobody at all while this is
    # empty. Live keys ignore it. "*" means anyone and is for automated
    # tests only: never set it on a deployed server.
    razorpay_test_buyers: str = ""
    # SAC code printed on GST invoices (app.core.invoicing): 997331,
    # software licensing / SaaS (the user, 2026-12-19). INVOICE_SAC
    # overrides it; already issued invoices keep the code they were issued
    # with.
    invoice_sac: str = "997331"
    # Payments in US dollars for customers outside India (the user,
    # 2026-12-18). Off until BOTH are set: USD_CHECKOUT=true, once Razorpay
    # has approved international payments on the account, and the ARN of
    # the Letter of Undertaking filed on the GST portal, under which these
    # exports are zero-rated (printed on every export invoice).
    usd_checkout: bool = False
    export_lut_arn: str = ""
    # The LUT's last day, YYYY-MM-DD (EXPORT_LUT_VALID_TO). A LUT covers one
    # financial year, to 31 March: after this day dollar checkout closes on
    # its own until the next LUT's ARN and date are set. Unset, it is closed.
    export_lut_valid_to: date | None = None
    # Signs the visitor's country on the web app (app/price-region, as
    # REGION_SIGNING_SECRET on Vercel) so this server can trust it. Unset,
    # everyone pays in rupees.
    region_signing_secret: str = ""
    admin_emails: str = "bharathrockz.k@gmail.com,tanishqkundrapu@gmail.com"  # comma-separated emails allowed to access admin endpoints
    # Subset of admin_emails with NO normal app access at all — see
    # app.main's admin_only_restriction_middleware. Both current admins are
    # admin-only; a future admin added to admin_emails but left out of this
    # list would keep full normal-user access alongside the dashboard.
    admin_only_emails: str = "bharathrockz.k@gmail.com,tanishqkundrapu@gmail.com"

    # A key this class no longer declares (AI_PROVIDER, GEMINI_API_KEY —
    # Gemini was removed) must not fail startup on a deploy whose .env still
    # carries it.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def migration_url(self) -> str:
        return self.migration_database_url or self.database_url

settings = Settings()
