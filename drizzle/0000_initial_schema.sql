CREATE TYPE "public"."competition_status" AS ENUM('draft', 'active', 'finalized');--> statement-breakpoint
CREATE TYPE "public"."competitor_status" AS ENUM('pending', 'confirmed', 'rejected', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."experience" AS ENUM('lt1', 'y1_2', 'y3_5', 'y6_10', 'gt10');--> statement-breakpoint
CREATE TYPE "public"."gender" AS ENUM('female', 'male');--> statement-breakpoint
CREATE TYPE "public"."grade_scale" AS ENUM('font', 'gym');--> statement-breakpoint
CREATE TYPE "public"."round_kind" AS ENUM('open', 'semi', 'final');--> statement-breakpoint
CREATE TYPE "public"."round_status" AS ENUM('upcoming', 'live', 'closed', 'finalized');--> statement-breakpoint
CREATE TYPE "public"."staff_role" AS ENUM('referee', 'admin');--> statement-breakpoint
CREATE TABLE "ascent" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competitor_id" uuid NOT NULL,
	"route_id" uuid NOT NULL,
	"attempts" integer,
	"zone_attempt" integer,
	"top_attempt" integer,
	"entered_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ascent_competitor_route" UNIQUE("competitor_id","route_id"),
	CONSTRAINT "ascent_attempts_positive" CHECK ("ascent"."attempts" is null or "ascent"."attempts" >= 1),
	CONSTRAINT "ascent_zone_positive" CHECK ("ascent"."zone_attempt" is null or "ascent"."zone_attempt" >= 1),
	CONSTRAINT "ascent_top_positive" CHECK ("ascent"."top_attempt" is null or "ascent"."top_attempt" >= 1),
	CONSTRAINT "ascent_zone_before_top" CHECK ("ascent"."zone_attempt" is null or "ascent"."top_attempt" is null or "ascent"."zone_attempt" <= "ascent"."top_attempt"),
	CONSTRAINT "ascent_top_within_attempts" CHECK ("ascent"."top_attempt" is null or "ascent"."attempts" is null or "ascent"."top_attempt" <= "ascent"."attempts"),
	CONSTRAINT "ascent_zone_within_attempts" CHECK ("ascent"."zone_attempt" is null or "ascent"."attempts" is null or "ascent"."zone_attempt" <= "ascent"."attempts")
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"table_name" text NOT NULL,
	"row_id" uuid NOT NULL,
	"staff_user_id" uuid,
	"before" jsonb,
	"after" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "category" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" uuid NOT NULL,
	"code" text NOT NULL,
	"gender" "gender" NOT NULL,
	"name_en" text NOT NULL,
	"name_tr" text NOT NULL,
	"sequence" integer NOT NULL,
	CONSTRAINT "category_code_per_edition" UNIQUE("competition_id","code"),
	CONSTRAINT "category_id_edition" UNIQUE("id","competition_id")
);
--> statement-breakpoint
CREATE TABLE "competition" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"year" integer NOT NULL,
	"name" text NOT NULL,
	"registration_opens_at" timestamp with time zone,
	"registration_closes_at" timestamp with time zone,
	"is_current" boolean DEFAULT false NOT NULL,
	"status" "competition_status" DEFAULT 'draft' NOT NULL,
	"finalized_at" timestamp with time zone,
	"finalized_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "competition_year_unique" UNIQUE("year"),
	CONSTRAINT "competition_registration_order" CHECK ("competition"."registration_opens_at" is null or "competition"."registration_closes_at" is null
          or "competition"."registration_opens_at" < "competition"."registration_closes_at")
);
--> statement-breakpoint
CREATE TABLE "competitor" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"bib" integer NOT NULL,
	"club" text,
	"city" text NOT NULL,
	"experience" "experience" NOT NULL,
	"grade_scale" "grade_scale",
	"grade_value" text,
	"person_changes" jsonb,
	"consent_at" timestamp with time zone NOT NULL,
	"status" "competitor_status" DEFAULT 'pending' NOT NULL,
	"parental_consent_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"confirmed_by" uuid,
	"registered_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "competitor_person_per_edition" UNIQUE("competition_id","person_id"),
	CONSTRAINT "competitor_bib_per_edition" UNIQUE("competition_id","bib"),
	CONSTRAINT "competitor_bib_positive" CHECK ("competitor"."bib" > 0),
	CONSTRAINT "competitor_grade_pair" CHECK (("competitor"."grade_scale" is null) = ("competitor"."grade_value" is null)),
	CONSTRAINT "competitor_confirmed_has_who_and_when" CHECK ("competitor"."status" <> 'confirmed' or ("competitor"."confirmed_at" is not null and "competitor"."confirmed_by" is not null))
);
--> statement-breakpoint
CREATE TABLE "final_result" (
	"competition_id" uuid NOT NULL,
	"competitor_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"rank" integer NOT NULL,
	"last_round_id" uuid NOT NULL,
	CONSTRAINT "final_result_pk" PRIMARY KEY("competition_id","competitor_id"),
	CONSTRAINT "final_result_rank_positive" CHECK ("final_result"."rank" >= 1)
);
--> statement-breakpoint
CREATE TABLE "gym_grade" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name_en" text NOT NULL,
	"name_tr" text NOT NULL,
	"color_hex" text NOT NULL,
	"sequence" integer NOT NULL,
	CONSTRAINT "gym_grade_code_per_edition" UNIQUE("competition_id","code"),
	CONSTRAINT "gym_grade_color_hex" CHECK ("gym_grade"."color_hex" ~ '^#[0-9a-fA-F]{6}$')
);
--> statement-breakpoint
CREATE TABLE "person" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"gender" "gender" NOT NULL,
	"birth_date" date NOT NULL,
	"email" text NOT NULL,
	"email_verified_at" timestamp with time zone,
	"phone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_email_unique" UNIQUE("email"),
	CONSTRAINT "person_email_normalised" CHECK ("person"."email" = lower(trim("person"."email")))
);
--> statement-breakpoint
CREATE TABLE "round" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" uuid NOT NULL,
	"kind" "round_kind" NOT NULL,
	"sequence" integer NOT NULL,
	"advance_count" integer,
	"pot_points" integer,
	"flash_bonus_multiplier" numeric(4, 2),
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"status" "round_status" DEFAULT 'upcoming' NOT NULL,
	"finalized_at" timestamp with time zone,
	"finalized_by" uuid,
	CONSTRAINT "round_kind_per_edition" UNIQUE("competition_id","kind"),
	CONSTRAINT "round_sequence_per_edition" UNIQUE("competition_id","sequence"),
	CONSTRAINT "round_advance_count_positive" CHECK ("round"."advance_count" is null or "round"."advance_count" > 0),
	CONSTRAINT "round_open_scoring_settings" CHECK (("round"."kind" = 'open'
            and "round"."pot_points" is not null and "round"."pot_points" > 0
            and "round"."flash_bonus_multiplier" is not null and "round"."flash_bonus_multiplier" >= 1)
          or ("round"."kind" <> 'open' and "round"."pot_points" is null and "round"."flash_bonus_multiplier" is null)),
	CONSTRAINT "round_dates_order" CHECK ("round"."starts_at" is null or "round"."ends_at" is null or "round"."starts_at" < "round"."ends_at")
);
--> statement-breakpoint
CREATE TABLE "round_entry" (
	"round_id" uuid NOT NULL,
	"competitor_id" uuid NOT NULL,
	"start_order" integer,
	CONSTRAINT "round_entry_pk" PRIMARY KEY("round_id","competitor_id")
);
--> statement-breakpoint
CREATE TABLE "round_result" (
	"round_id" uuid NOT NULL,
	"competitor_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"rank" integer NOT NULL,
	"score" numeric(10, 2) NOT NULL,
	"tops" integer NOT NULL,
	"flashes" integer,
	"zones" integer,
	"top_attempts" integer,
	"zone_attempts" integer,
	"advanced" boolean NOT NULL,
	CONSTRAINT "round_result_pk" PRIMARY KEY("round_id","competitor_id"),
	CONSTRAINT "round_result_rank_positive" CHECK ("round_result"."rank" >= 1)
);
--> statement-breakpoint
CREATE TABLE "route" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"round_id" uuid NOT NULL,
	"category_id" uuid,
	"label" text NOT NULL,
	"color" text,
	"sequence" integer NOT NULL,
	CONSTRAINT "route_label_per_round" UNIQUE("round_id","label")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"staff_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "signup_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"competition_id" uuid NOT NULL,
	"email" text NOT NULL,
	"form_data" jsonb NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "signup_request_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "signup_request_email_normalised" CHECK ("signup_request"."email" = lower(trim("signup_request"."email")))
);
--> statement-breakpoint
CREATE TABLE "staff_user" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"name" text NOT NULL,
	"role" "staff_role" NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_user_username_unique" UNIQUE("username"),
	CONSTRAINT "staff_user_username_lower" CHECK ("staff_user"."username" = lower("staff_user"."username"))
);
--> statement-breakpoint
ALTER TABLE "ascent" ADD CONSTRAINT "ascent_competitor_id_competitor_id_fk" FOREIGN KEY ("competitor_id") REFERENCES "public"."competitor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ascent" ADD CONSTRAINT "ascent_route_id_route_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."route"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ascent" ADD CONSTRAINT "ascent_entered_by_staff_user_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."staff_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_staff_user_id_staff_user_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."staff_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category" ADD CONSTRAINT "category_competition_id_competition_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competition" ADD CONSTRAINT "competition_finalized_by_staff_user_id_fk" FOREIGN KEY ("finalized_by") REFERENCES "public"."staff_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competition" ADD CONSTRAINT "competition_created_by_staff_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."staff_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitor" ADD CONSTRAINT "competitor_competition_id_competition_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitor" ADD CONSTRAINT "competitor_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitor" ADD CONSTRAINT "competitor_confirmed_by_staff_user_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."staff_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitor" ADD CONSTRAINT "competitor_registered_by_staff_user_id_fk" FOREIGN KEY ("registered_by") REFERENCES "public"."staff_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "competitor" ADD CONSTRAINT "competitor_category_same_edition" FOREIGN KEY ("category_id","competition_id") REFERENCES "public"."category"("id","competition_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_result" ADD CONSTRAINT "final_result_competition_id_competition_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_result" ADD CONSTRAINT "final_result_competitor_id_competitor_id_fk" FOREIGN KEY ("competitor_id") REFERENCES "public"."competitor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_result" ADD CONSTRAINT "final_result_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_result" ADD CONSTRAINT "final_result_last_round_id_round_id_fk" FOREIGN KEY ("last_round_id") REFERENCES "public"."round"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gym_grade" ADD CONSTRAINT "gym_grade_competition_id_competition_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round" ADD CONSTRAINT "round_competition_id_competition_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round" ADD CONSTRAINT "round_finalized_by_staff_user_id_fk" FOREIGN KEY ("finalized_by") REFERENCES "public"."staff_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entry" ADD CONSTRAINT "round_entry_round_id_round_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."round"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entry" ADD CONSTRAINT "round_entry_competitor_id_competitor_id_fk" FOREIGN KEY ("competitor_id") REFERENCES "public"."competitor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_result" ADD CONSTRAINT "round_result_round_id_round_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."round"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_result" ADD CONSTRAINT "round_result_competitor_id_competitor_id_fk" FOREIGN KEY ("competitor_id") REFERENCES "public"."competitor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_result" ADD CONSTRAINT "round_result_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route" ADD CONSTRAINT "route_round_id_round_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."round"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route" ADD CONSTRAINT "route_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_staff_user_id_staff_user_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."staff_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signup_request" ADD CONSTRAINT "signup_request_competition_id_competition_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ascent_route_idx" ON "ascent" USING btree ("route_id");--> statement-breakpoint
CREATE INDEX "audit_log_row_idx" ON "audit_log" USING btree ("table_name","row_id");--> statement-breakpoint
CREATE UNIQUE INDEX "competition_one_current" ON "competition" USING btree ("is_current") WHERE "competition"."is_current";--> statement-breakpoint
CREATE INDEX "final_result_leaderboard_idx" ON "final_result" USING btree ("competition_id","category_id","rank");--> statement-breakpoint
CREATE INDEX "round_result_leaderboard_idx" ON "round_result" USING btree ("round_id","category_id","rank");--> statement-breakpoint
CREATE INDEX "session_staff_user_idx" ON "session" USING btree ("staff_user_id");--> statement-breakpoint
CREATE INDEX "signup_request_email_idx" ON "signup_request" USING btree ("competition_id","email");