CREATE TABLE "agreements" (
	"order_id" uuid PRIMARY KEY NOT NULL,
	"version" smallint DEFAULT 1 NOT NULL,
	"terms" jsonb NOT NULL,
	"buyer_signature" jsonb,
	"seller_signature" jsonb,
	"wanted" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sent" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;