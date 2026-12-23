CREATE TABLE "policy_acceptances" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "policy_acceptances_once" UNIQUE("document_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "questionnaire_answers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"question" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"answer" text,
	"body" text DEFAULT '' NOT NULL,
	"citations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"confidence" double precision,
	"review_reason" text,
	"author" text DEFAULT 'agent' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "questionnaire_answers_position" UNIQUE("document_id","position"),
	CONSTRAINT "questionnaire_answers_status" CHECK ("questionnaire_answers"."status" in ('pending', 'needs_review', 'ready', 'approved')),
	CONSTRAINT "questionnaire_answers_answer" CHECK ("questionnaire_answers"."answer" is null or "questionnaire_answers"."answer" in ('yes', 'no', 'partial', 'unknown')),
	CONSTRAINT "questionnaire_answers_author" CHECK ("questionnaire_answers"."author" in ('agent', 'human')),
	CONSTRAINT "questionnaire_answers_confidence" CHECK ("questionnaire_answers"."confidence" is null or "questionnaire_answers"."confidence" between 0 and 1),
	CONSTRAINT "questionnaire_answers_ready_cited" CHECK ("questionnaire_answers"."status" <> 'ready' or (coalesce("questionnaire_answers"."answer", 'unknown') <> 'unknown' and jsonb_array_length("questionnaire_answers"."citations") > 0 and coalesce("questionnaire_answers"."confidence", 0) >= 0.7))
);
--> statement-breakpoint
CREATE TABLE "report_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"company" text NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_requests_email_lowercase" CHECK ("report_requests"."email" = lower("report_requests"."email"))
);
--> statement-breakpoint
CREATE TABLE "slack_channels" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"label" text NOT NULL,
	"wrapped_webhook" "bytea" NOT NULL,
	"timezone" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"last_error" text,
	"last_sent_at" timestamp with time zone,
	"last_digest_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "slack_channels_org_id_unique" UNIQUE("org_id"),
	CONSTRAINT "slack_channels_status" CHECK ("slack_channels"."status" in ('pending', 'active', 'error'))
);
--> statement-breakpoint
CREATE TABLE "trust_pages" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"headline" text DEFAULT '' NOT NULL,
	"intro" text DEFAULT '' NOT NULL,
	"show_controls" boolean DEFAULT false NOT NULL,
	"show_last_verified" boolean DEFAULT false NOT NULL,
	"show_policies" boolean DEFAULT false NOT NULL,
	"accept_requests" boolean DEFAULT false NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "policy_acceptances" ADD CONSTRAINT "policy_acceptances_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy_acceptances" ADD CONSTRAINT "policy_acceptances_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy_acceptances" ADD CONSTRAINT "policy_acceptances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_answers" ADD CONSTRAINT "questionnaire_answers_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_answers" ADD CONSTRAINT "questionnaire_answers_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaire_answers" ADD CONSTRAINT "questionnaire_answers_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_requests" ADD CONSTRAINT "report_requests_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slack_channels" ADD CONSTRAINT "slack_channels_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_pages" ADD CONSTRAINT "trust_pages_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trust_pages" ADD CONSTRAINT "trust_pages_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_requests_org_created" ON "report_requests" USING btree ("org_id","created_at");--> statement-breakpoint
-- Same tenant policy as every org_id table (0002_rls.sql).
do $$
declare
  t text;
begin
  foreach t in array array['questionnaire_answers', 'policy_acceptances', 'slack_channels', 'trust_pages', 'report_requests'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format(
      'create policy tenant_isolation on public.%I
         using (org_id = nullif(current_setting(''app.org_id'', true), '''')::uuid)
         with check (org_id = nullif(current_setting(''app.org_id'', true), '''')::uuid)',
      t);
  end loop;
end $$;
--> statement-breakpoint
grant select, insert, update, delete on public.questionnaire_answers, public.slack_channels, public.trust_pages, public.report_requests to app_user;
--> statement-breakpoint
-- An acceptance is a record of what a person agreed to: insert and read, never rewritten.
grant select, insert on public.policy_acceptances to app_user;
