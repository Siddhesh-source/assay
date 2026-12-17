ALTER TABLE "remediations" DROP CONSTRAINT "remediations_status";--> statement-breakpoint
ALTER TABLE "remediations" ADD COLUMN "requested_by" uuid;--> statement-breakpoint
ALTER TABLE "remediations" ADD CONSTRAINT "remediations_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "remediations" ADD CONSTRAINT "remediations_status" CHECK ("remediations"."status" in ('requested', 'proposed', 'approved', 'rejected', 'merged'));