-- Migration 0001: PostgreSQL extensions, integrity constraints, exclusion guard, and rating trigger
-- Safe to re-run idempotently.

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Domain integrity CHECK constraints
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_check_out_after_check_in'
  ) THEN
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_check_out_after_check_in
      CHECK (check_out > check_in);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_guests_positive'
  ) THEN
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_guests_positive
      CHECK (guests >= 1);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_amounts_non_negative'
  ) THEN
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_amounts_non_negative
      CHECK (subtotal_cents >= 0 AND discount_cents >= 0 AND tax_cents >= 0 AND service_fee_cents >= 0 AND total_cents >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'rooms_capacity_and_price_positive'
  ) THEN
    ALTER TABLE rooms
      ADD CONSTRAINT rooms_capacity_and_price_positive
      CHECK (max_guests >= 1 AND price_per_night_cents > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'reviews_rating_range'
  ) THEN
    ALTER TABLE reviews
      ADD CONSTRAINT reviews_rating_range
      CHECK (rating BETWEEN 1 AND 5);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'hotels_seed_rating_range'
  ) THEN
    ALTER TABLE hotels
      ADD CONSTRAINT hotels_seed_rating_range
      CHECK (seed_rating BETWEEN 0 AND 5 AND seed_review_count >= 0);
  END IF;
END $$;

-- 2. Double-layer booking overlap guard (second layer after SELECT ... FOR UPDATE)
-- PostgreSQL exclusion predicates must be immutable, so pending expiry is enforced
-- in the transactional FOR UPDATE overlap query, while confirmed/completed stays
-- are hard-guarded here at the database engine level.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_no_overlap'
  ) THEN
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_no_overlap
      EXCLUDE USING gist (
        room_id WITH =,
        daterange(check_in, check_out, '[)') WITH &&
      )
      WHERE (status IN ('confirmed', 'completed'));
  END IF;
END $$;

-- 3. Rating aggregation trigger preserving seeded baseline rating & review count
CREATE OR REPLACE FUNCTION refresh_hotel_rating(target_hotel_id INTEGER)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_seed_rating NUMERIC(3,2);
  v_seed_count INTEGER;
  v_live_sum NUMERIC;
  v_live_count INTEGER;
  v_total_count INTEGER;
  v_weighted NUMERIC(3,2);
BEGIN
  SELECT seed_rating, seed_review_count
    INTO v_seed_rating, v_seed_count
    FROM hotels
   WHERE id = target_hotel_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(rating), 0), COUNT(*)
    INTO v_live_sum, v_live_count
    FROM reviews
   WHERE hotel_id = target_hotel_id;

  v_total_count := v_seed_count + v_live_count;
  IF v_total_count = 0 THEN
    v_weighted := 0.00;
  ELSE
    v_weighted := ROUND(((v_seed_rating * v_seed_count) + v_live_sum)::NUMERIC / v_total_count, 2);
  END IF;

  UPDATE hotels
     SET rating = v_weighted,
         review_count = v_total_count,
         updated_at = NOW()
   WHERE id = target_hotel_id;
END;
$$;

CREATE OR REPLACE FUNCTION trg_reviews_refresh_hotel_rating()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM refresh_hotel_rating(OLD.hotel_id);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.hotel_id <> NEW.hotel_id THEN
    PERFORM refresh_hotel_rating(OLD.hotel_id);
  END IF;

  PERFORM refresh_hotel_rating(NEW.hotel_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS reviews_refresh_hotel_rating ON reviews;
CREATE TRIGGER reviews_refresh_hotel_rating
AFTER INSERT OR UPDATE OR DELETE ON reviews
FOR EACH ROW
EXECUTE FUNCTION trg_reviews_refresh_hotel_rating();

-- 4. One loyalty award per booking guard
CREATE UNIQUE INDEX IF NOT EXISTS loyalty_ledger_booking_unique_idx
  ON loyalty_ledger (booking_id)
  WHERE booking_id IS NOT NULL;
