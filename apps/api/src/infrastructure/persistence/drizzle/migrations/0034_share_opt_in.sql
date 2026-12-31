ALTER TABLE "sessions" ADD COLUMN "shared_at" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profile_private" boolean DEFAULT false NOT NULL;