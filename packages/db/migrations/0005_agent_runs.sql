CREATE TABLE "agent_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"agent" text NOT NULL,
	"prompt_version" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"input_sha256" text NOT NULL,
	"output" jsonb NOT NULL,
	"valid" boolean NOT NULL,
	"tokens_in" integer NOT NULL,
	"tokens_out" integer NOT NULL,
	"latency_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_runs_input_sha256" CHECK ("agent_runs"."input_sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "explanation" jsonb;--> statement-breakpoint
ALTER TABLE "findings" ADD COLUMN "explained_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_runs_org_created" ON "agent_runs" USING btree ("org_id","created_at");--> statement-breakpoint
-- Same tenant policy as every org_id table (0002_rls.sql).
alter table public.agent_runs enable row level security;
--> statement-breakpoint
alter table public.agent_runs force row level security;
--> statement-breakpoint
create policy tenant_isolation on public.agent_runs
  using (org_id = nullif(current_setting('app.org_id', true), '')::uuid)
  with check (org_id = nullif(current_setting('app.org_id', true), '')::uuid);
--> statement-breakpoint
-- A run is a record of what happened: insert and read, delete only for 90-day retention.
grant select, insert, delete on public.agent_runs to app_user;
