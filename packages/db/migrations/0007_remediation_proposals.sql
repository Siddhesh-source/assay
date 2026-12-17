ALTER TABLE "remediations" DROP CONSTRAINT "remediations_status";--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "integration_id" uuid;--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "repository" text;--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "base_branch" text;--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "base_sha" text;--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "changes" jsonb;--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "checks" jsonb;--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "pr_title" text;--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "pr_body" text;--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "risk" text;--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "branch" text;--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "pr_number" integer;--> statement-breakpoint
ALTER TABLE "remediations" ADD CONSTRAINT "remediations_integration_id_integrations_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integrations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "remediations" ADD CONSTRAINT "remediations_risk" CHECK ("remediations"."risk" is null or "remediations"."risk" in ('low', 'medium', 'high'));--> statement-breakpoint
ALTER TABLE "remediations" ADD CONSTRAINT "remediations_status" CHECK ("remediations"."status" in ('requested', 'proposed', 'needs_human', 'approved', 'rejected', 'merged'));