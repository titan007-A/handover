CREATE TABLE "creations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"public_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"studio_id" text,
	"brief" jsonb NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"title" text NOT NULL,
	"duration_sec" integer,
	"video_id" integer,
	"file_of" text,
	"tried_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "creations_public_id_unique" UNIQUE("public_id"),
	CONSTRAINT "creations_studio_id_unique" UNIQUE("studio_id")
);
--> statement-breakpoint
ALTER TABLE "creations" ADD CONSTRAINT "creations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "creations_user_idx" ON "creations" USING btree ("user_id","created_at");