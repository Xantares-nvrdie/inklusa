ALTER TYPE "public"."action_plan_status" ADD VALUE 'CANCELLED';--> statement-breakpoint
CREATE TABLE "student_handover_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"author_id" text NOT NULL,
	"academic_period" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "student_handover_notes_student_id_unique" UNIQUE("student_id")
);
--> statement-breakpoint
ALTER TABLE "student_handover_notes" ADD CONSTRAINT "student_handover_notes_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_handover_notes" ADD CONSTRAINT "student_handover_notes_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "student_handover_notes_student_idx" ON "student_handover_notes" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "action_plans_student_idx" ON "action_plans" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "action_plans_intervention_idx" ON "action_plans" USING btree ("intervention_slug");--> statement-breakpoint
CREATE INDEX "action_plans_created_at_idx" ON "action_plans" USING btree ("created_at");