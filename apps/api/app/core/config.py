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
    # Models, chosen by the user 2026-12-17: gpt-6.1-terra for every step, a
    # trial of its cost and quality (there is no 6.0 Terra). Credit prices are
    # unchanged. One tailor of a 21-point résumé that day: gpt-6.1-terra
    # ~$0.08 / 98-125s, gpt-6-luna $0.008 / 83s. To go back, set all four to
    # gpt-6-luna, the choice from 2026-12-09. Measured then on a
    # 23-point résumé, one tailor: gpt-6-luna $0.0096 / 46s, gpt-4.1-mini +
    # gpt-4o-mini $0.018 / 51s, gpt-6.2-sol ~$0.19, gpt-5.6-sol $0.54. On the
    # tailoring evals luna kept every concrete detail, padded no more than
    # 6.2-sol and had 4% of rewrites reverted by the fact-lock (4.1-mini: 21%).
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
    openai_model_light: str = "gpt-6.1-terra"
    # "premium" tier: JD analysis and its semantic check, every tailoring
    # call (planner, writer, gap filler, number questions, summary, point
    # rewrites) and the interview question set.
    openai_model_main: str = "gpt-6.1-terra"
    # The "standard" tier: interview answers and follow-ups.
    openai_model_standard: str = "gpt-6.1-terra"
    # Company intel with live web search (Agent 0), cached per company.
    openai_model_research: str = "gpt-6.1-terra"
    # Site-wide ceiling on OpenAI spend per UTC day (USD), priced from
    # ai_usage_events — see app.core.ai_budget. AI features pause once it's
    # reached. 0 turns it off. The busiest day so far (2026-10-11) was ~$0.19.
    ai_daily_spend_limit_usd: float = 10.0
    # Site-wide cap on AI actions (tailor, analyze, rewrite…) started per
    # minute, across every user — so a swarm of accounts can't saturate the
    # OpenAI quota and stall the site for everyone. Checked before anything
    # is charged. The busiest minute so far (2026-09-16) had 2 actions.
    ai_global_requests_per_minute: int = 60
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
