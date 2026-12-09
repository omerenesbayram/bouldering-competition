-- Hand-written migration: rules the table definitions in api/db/schema.ts cannot express,
-- because they need to look at another table or record who made a change.
--
-- Every error raised here uses the same error code as the API (for example ROUND_FINALIZED) as
-- its message, so the API can pass it on in its usual { error: { code, message } } shape.
-- These triggers are a safety net: the API checks the same rules first and gives a clear error;
-- the triggers make sure a bug or a manual edit cannot get around them.

-- ---------------------------------------------------------------------------------------------
-- 1. A boulder's category must fit its round.
--    Open round: no category (both categories climb it).
--    Semi/final: a category is required, and it must belong to the same edition as the round.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION route_category_check() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  round_kind_value round_kind;
  round_edition uuid;
  category_edition uuid;
BEGIN
  SELECT kind, competition_id INTO round_kind_value, round_edition
    FROM round WHERE id = NEW.round_id;

  IF round_kind_value = 'open' AND NEW.category_id IS NOT NULL THEN
    RAISE EXCEPTION 'ROUTE_CATEGORY_NOT_ALLOWED'
      USING DETAIL = 'An open-round boulder is climbed by every category, so it has no category.';
  END IF;

  IF round_kind_value <> 'open' AND NEW.category_id IS NULL THEN
    RAISE EXCEPTION 'ROUTE_CATEGORY_REQUIRED'
      USING DETAIL = 'A semi-final or final boulder belongs to one category.';
  END IF;

  IF NEW.category_id IS NOT NULL THEN
    SELECT competition_id INTO category_edition FROM category WHERE id = NEW.category_id;
    IF category_edition <> round_edition THEN
      RAISE EXCEPTION 'ROUTE_CATEGORY_OTHER_EDITION'
        USING DETAIL = 'The category belongs to a different edition than the round.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER route_category_check
  BEFORE INSERT OR UPDATE ON route
  FOR EACH ROW EXECUTE FUNCTION route_category_check();
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- 2. Ascents (results).
--    a) Results of a finalized round cannot be added, changed or deleted.
--    b) The result has the right shape for the round:
--       open round  - top_attempt is 1 (flash) or 2 (top); attempts and zone_attempt are empty.
--       semi/final  - attempts is filled in; a top implies a zone.
--    c) The competitor belongs to the round's edition, and in semi/final to the boulder's
--       category.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION ascent_check() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  round_kind_value round_kind;
  round_status_value round_status;
  round_edition uuid;
  route_category uuid;
  competitor_edition uuid;
  competitor_category uuid;
BEGIN
  -- a) The row being replaced or deleted must not be in a finalized round.
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT r.status INTO round_status_value
      FROM route ro JOIN round r ON r.id = ro.round_id
      WHERE ro.id = OLD.route_id;
    IF round_status_value = 'finalized' THEN
      RAISE EXCEPTION 'ROUND_FINALIZED'
        USING DETAIL = 'Results of a finalized round cannot change. Reopen the round first.';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  -- The new row: look up its round and boulder.
  SELECT r.kind, r.status, r.competition_id, ro.category_id
    INTO round_kind_value, round_status_value, round_edition, route_category
    FROM route ro JOIN round r ON r.id = ro.round_id
    WHERE ro.id = NEW.route_id;

  IF round_status_value = 'finalized' THEN
    RAISE EXCEPTION 'ROUND_FINALIZED'
      USING DETAIL = 'Results of a finalized round cannot change. Reopen the round first.';
  END IF;

  -- b) The shape of the result.
  IF round_kind_value = 'open' THEN
    IF NEW.attempts IS NOT NULL OR NEW.zone_attempt IS NOT NULL
       OR NEW.top_attempt IS NULL OR NEW.top_attempt NOT IN (1, 2) THEN
      RAISE EXCEPTION 'ASCENT_INVALID_FOR_ROUND'
        USING DETAIL = 'Open round: top_attempt must be 1 (flash) or 2 (top); attempts and zone_attempt must be empty. No top = no row.';
    END IF;
  ELSE
    IF NEW.attempts IS NULL THEN
      RAISE EXCEPTION 'ASCENT_INVALID_FOR_ROUND'
        USING DETAIL = 'Semi-final / final: attempts must be filled in.';
    END IF;
    IF NEW.top_attempt IS NOT NULL AND NEW.zone_attempt IS NULL THEN
      RAISE EXCEPTION 'ASCENT_INVALID_FOR_ROUND'
        USING DETAIL = 'Semi-final / final: a top also counts as reaching the zone, so zone_attempt must be filled in.';
    END IF;
  END IF;

  -- c) The competitor fits the round and the boulder.
  SELECT competition_id, category_id INTO competitor_edition, competitor_category
    FROM competitor WHERE id = NEW.competitor_id;

  IF competitor_edition <> round_edition THEN
    RAISE EXCEPTION 'ASCENT_WRONG_EDITION'
      USING DETAIL = 'The competitor is entered in a different edition than this boulder.';
  END IF;

  IF route_category IS NOT NULL AND route_category <> competitor_category THEN
    RAISE EXCEPTION 'ASCENT_WRONG_CATEGORY'
      USING DETAIL = 'This boulder belongs to another category.';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER ascent_check
  BEFORE INSERT OR UPDATE OR DELETE ON ascent
  FOR EACH ROW EXECUTE FUNCTION ascent_check();
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- 3. person.updated_at is set on every change, whoever makes it.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER person_set_updated_at
  BEFORE UPDATE ON person
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- 4. Audit log: every insert, update and delete on the important tables is written to
--    audit_log, with the row before and after.
--
--    Who made the change: the API runs each staff request in a transaction and first calls
--      SELECT set_config('app.staff_user_id', '<staff user id>', true);
--    ("true" = only for this transaction). The trigger reads it back. When it is not set - a
--    public sign-up, or a change made by hand - staff_user_id is left empty.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION audit_row() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  staff_id uuid := nullif(current_setting('app.staff_user_id', true), '')::uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO audit_log (table_name, row_id, staff_user_id, before, after)
      VALUES (TG_TABLE_NAME, NEW.id, staff_id, NULL, to_jsonb(NEW));
  ELSIF TG_OP = 'UPDATE' THEN
    -- An update that changes nothing is not worth a log line.
    IF to_jsonb(OLD) IS DISTINCT FROM to_jsonb(NEW) THEN
      INSERT INTO audit_log (table_name, row_id, staff_user_id, before, after)
        VALUES (TG_TABLE_NAME, NEW.id, staff_id, to_jsonb(OLD), to_jsonb(NEW));
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO audit_log (table_name, row_id, staff_user_id, before, after)
      VALUES (TG_TABLE_NAME, OLD.id, staff_id, to_jsonb(OLD), NULL);
  END IF;
  RETURN NULL; -- the return value of an AFTER trigger is ignored
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_ascent AFTER INSERT OR UPDATE OR DELETE ON ascent
  FOR EACH ROW EXECUTE FUNCTION audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_competitor AFTER INSERT OR UPDATE OR DELETE ON competitor
  FOR EACH ROW EXECUTE FUNCTION audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_person AFTER INSERT OR UPDATE OR DELETE ON person
  FOR EACH ROW EXECUTE FUNCTION audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_round AFTER INSERT OR UPDATE OR DELETE ON round
  FOR EACH ROW EXECUTE FUNCTION audit_row();
--> statement-breakpoint
CREATE TRIGGER audit_competition AFTER INSERT OR UPDATE OR DELETE ON competition
  FOR EACH ROW EXECUTE FUNCTION audit_row();
