-- Hand-written migration: a boulder's label is unique within its edition, not just its round.
--
-- The public boulder page is /editions/{year}/boulders/{label}, so two boulders with the same
-- label in different rounds of one edition (say W-1 in the semi and in the final) would make one
-- of them unreachable. The table only has UNIQUE(round_id, label); this needs the round table to
-- find the edition, so it is a trigger. The message is the API error code, like the others.
CREATE FUNCTION route_label_per_edition_check() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  round_edition uuid;
BEGIN
  SELECT competition_id INTO round_edition FROM round WHERE id = NEW.round_id;

  IF EXISTS (
    SELECT 1
      FROM route
      JOIN round ON round.id = route.round_id
     WHERE round.competition_id = round_edition
       AND route.label = NEW.label
       AND route.id <> NEW.id
  ) THEN
    RAISE EXCEPTION 'BOULDER_LABEL_TAKEN'
      USING DETAIL = 'Another boulder in this edition already has this label.';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER route_label_per_edition_check
  BEFORE INSERT OR UPDATE OF label, round_id ON route
  FOR EACH ROW EXECUTE FUNCTION route_label_per_edition_check();
