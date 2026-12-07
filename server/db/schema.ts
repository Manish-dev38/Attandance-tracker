export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  roll_number text,
  is_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text NOT NULL,
  required_percentage numeric(5,2) NOT NULL DEFAULT 75 CHECK (required_percentage >= 0 AND required_percentage <= 100),
  historical_held integer NOT NULL DEFAULT 0 CHECK (historical_held >= 0),
  historical_attended integer NOT NULL DEFAULT 0 CHECK (historical_attended >= 0),
  remaining_classes integer NOT NULL DEFAULT 0 CHECK (remaining_classes >= 0),
  exam_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subjects_historical_valid CHECK (historical_attended <= historical_held)
);
CREATE INDEX IF NOT EXISTS subjects_user_idx ON subjects(user_id);

CREATE TABLE IF NOT EXISTS attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  subject_name text NOT NULL,
  attendance_date date NOT NULL,
  period_number integer NOT NULL CHECK (period_number >= 1 AND period_number <= 99),
  status text NOT NULL CHECK (status IN ('Present','Absent','Cancelled')),
  cancellation_source text CHECK (cancellation_source IN ('Manual','Automatic')),
  cancellation_run_id uuid,
  recorded_by_admin uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_user_subject_date_idx UNIQUE (user_id, attendance_date, period_number)
);
CREATE INDEX IF NOT EXISTS attendance_user_date_idx ON attendance_records(user_id, attendance_date);
CREATE INDEX IF NOT EXISTS attendance_user_subject_date_idx ON attendance_records(user_id, subject_id, attendance_date);
CREATE INDEX IF NOT EXISTS attendance_user_status_date_idx ON attendance_records(user_id, status, attendance_date);

CREATE TABLE IF NOT EXISTS timetable (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday integer NOT NULL CHECK (weekday >= 1 AND weekday <= 6),
  period_number integer NOT NULL CHECK (period_number >= 1 AND period_number <= 99),
  subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  start_time time,
  end_time time,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT timetable_slot UNIQUE (user_id, weekday, period_number)
);
CREATE INDEX IF NOT EXISTS timetable_user_weekday_idx ON timetable(user_id, weekday);

CREATE TABLE IF NOT EXISTS holidays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  holiday_date date NOT NULL,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT holidays_user_date UNIQUE (user_id, holiday_date)
);
CREATE INDEX IF NOT EXISTS holidays_user_date_idx ON holidays(user_id, holiday_date);

CREATE TABLE IF NOT EXISTS cancellation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_date date NOT NULL,
  trigger_source text NOT NULL CHECK (trigger_source IN ('cron','catchup','manual','day-close')),
  periods_checked integer NOT NULL DEFAULT 0,
  records_created integer NOT NULL DEFAULT 0,
  failed boolean NOT NULL DEFAULT false,
  error text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cancellation_runs_user_date_idx ON cancellation_runs(user_id, target_date, created_at);

CREATE TABLE IF NOT EXISTS audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attendance_record_id uuid,
  cancellation_run_id uuid,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('auto_cancelled','manual_cancelled','status_corrected','record_deleted','imported','admin_marked','admin_corrected','admin_viewed','admin_exported')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_events_user_date_idx ON audit_events(user_id, created_at DESC);

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS subjects_updated_at ON subjects;
CREATE TRIGGER subjects_updated_at BEFORE UPDATE ON subjects FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS attendance_updated_at ON attendance_records;
CREATE TRIGGER attendance_updated_at BEFORE UPDATE ON attendance_records FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS timetable_updated_at ON timetable;
CREATE TRIGGER timetable_updated_at BEFORE UPDATE ON timetable FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Additive migrations for existing databases (safe to re-run).
ALTER TABLE users ADD COLUMN IF NOT EXISTS roll_number text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS users_roll_number_unique ON users (lower(roll_number)) WHERE roll_number IS NOT NULL;
ALTER TABLE attendance_records ADD COLUMN IF NOT EXISTS recorded_by_admin uuid REFERENCES users(id);
ALTER TABLE audit_events ADD COLUMN IF NOT EXISTS actor_user_id uuid REFERENCES users(id);
ALTER TABLE audit_events DROP CONSTRAINT IF EXISTS audit_events_action_check;
ALTER TABLE audit_events ADD CONSTRAINT audit_events_action_check CHECK (action IN ('auto_cancelled','manual_cancelled','status_corrected','record_deleted','imported','admin_marked','admin_corrected','admin_viewed','admin_exported'));
CREATE INDEX IF NOT EXISTS audit_events_actor_idx ON audit_events(actor_user_id, created_at DESC);
ALTER TABLE attendance_records DROP CONSTRAINT IF EXISTS attendance_records_recorded_by_admin_fkey;
ALTER TABLE attendance_records ADD CONSTRAINT attendance_records_recorded_by_admin_fkey FOREIGN KEY (recorded_by_admin) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE audit_events DROP CONSTRAINT IF EXISTS audit_events_actor_user_id_fkey;
ALTER TABLE audit_events ADD CONSTRAINT audit_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL;
`
