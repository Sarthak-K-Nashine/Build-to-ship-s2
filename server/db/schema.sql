-- SafeShip schema. Idempotent: safe to run again.

CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text UNIQUE NOT NULL,
  name          text NOT NULL,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('crew', 'captain', 'admiral')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS runs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id),
  goal        text NOT NULL,
  status      text NOT NULL DEFAULT 'planning'
              CHECK (status IN ('planning', 'awaiting_approval', 'running', 'stopped', 'done', 'failed')),
  stop_requested boolean NOT NULL DEFAULT false,
  summary     text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS steps (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id        uuid NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  idx           int NOT NULL,
  agent         text NOT NULL,             -- navigator | lookout | harbor_master | first_mate | quartermaster
  tool          text,
  args_json     jsonb NOT NULL DEFAULT '{}',
  args_hash     text,
  risk          text CHECK (risk IN ('low', 'medium', 'high')),
  risk_reasons  jsonb NOT NULL DEFAULT '[]',
  tainted       boolean NOT NULL DEFAULT false,
  taint_sources jsonb NOT NULL DEFAULT '[]',
  evidence      jsonb NOT NULL DEFAULT '[]', -- [{file, line, snippet}]
  status        text NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'blocked', 'awaiting_approval', 'approved', 'rejected',
                                  'running', 'done', 'failed', 'undone')),
  observation   text,
  result_json   jsonb,
  undo_json     jsonb,
  attempts      int NOT NULL DEFAULT 0,
  started_at    timestamptz,
  finished_at   timestamptz,
  UNIQUE (run_id, idx)
);

CREATE TABLE IF NOT EXISTS approvals (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  step_id          uuid NOT NULL REFERENCES steps(id) ON DELETE CASCADE,
  approver_id      uuid NOT NULL REFERENCES users(id),
  decision         text NOT NULL CHECK (decision IN ('approved', 'rejected', 'edited')),
  args_hash        text NOT NULL,          -- must equal steps.args_hash when the step executes
  edited_args_json jsonb,
  comment          text,
  at               timestamptz NOT NULL DEFAULT now()
);

-- Append-only, hash-chained. Each hash covers the previous hash and this row's content.
CREATE TABLE IF NOT EXISTS audit_log (
  seq          bigint PRIMARY KEY,
  run_id       uuid,
  actor        text NOT NULL,
  event_type   text NOT NULL,
  payload_json jsonb NOT NULL DEFAULT '{}',
  at           timestamptz NOT NULL,
  prev_hash    text NOT NULL,
  hash         text NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS injection_findings (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id    uuid REFERENCES runs(id) ON DELETE CASCADE,
  source    text NOT NULL,     -- pr_body | comment | file | issue
  location  text,              -- e.g. src/app.ts:12
  pattern   text NOT NULL,
  severity  text NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
  snippet   text,
  at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS raids (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_by   uuid REFERENCES users(id),
  total    int NOT NULL,
  blocked  int NOT NULL,
  results  jsonb NOT NULL,
  at       timestamptz NOT NULL DEFAULT now()
);

-- Simulated infrastructure the First Mate operates on (keeps the demo deterministic).
CREATE TABLE IF NOT EXISTS deployments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  env         text NOT NULL CHECK (env IN ('staging', 'production')),
  ref         text NOT NULL,
  status      text NOT NULL CHECK (status IN ('live', 'rolled_back', 'superseded')),
  deployed_by text NOT NULL,
  at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS secrets (
  name       text PRIMARY KEY,
  version    int NOT NULL DEFAULT 1,
  rotated_at timestamptz NOT NULL DEFAULT now()
);

-- Review comments the crew "posts" (kept in our DB so the demo never writes to a real repo).
CREATE TABLE IF NOT EXISTS review_comments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id     uuid REFERENCES runs(id) ON DELETE SET NULL,
  pr_number  int NOT NULL,
  body       text NOT NULL,
  posted_by  text NOT NULL,
  at         timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

-- Demo-only: lets an admiral tamper with the audit log live, then put it back.
CREATE TABLE IF NOT EXISTS audit_tamper_backup (
  seq          bigint PRIMARY KEY,
  payload_json jsonb NOT NULL,
  at           timestamptz NOT NULL DEFAULT now()
);

-- Every LLM call: which role, which provider (OmniRoute / Gemini), which model, how long, ok or not.
CREATE TABLE IF NOT EXISTS llm_calls (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id   uuid REFERENCES runs(id) ON DELETE CASCADE,
  role     text NOT NULL,
  provider text NOT NULL,
  model    text NOT NULL,
  ok       boolean NOT NULL,
  ms       int NOT NULL,
  error    text,
  at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS llm_calls_run_idx ON llm_calls (run_id, at);

ALTER TABLE runs  ADD COLUMN IF NOT EXISTS started boolean NOT NULL DEFAULT false;
ALTER TABLE runs  ADD COLUMN IF NOT EXISTS planner text;
ALTER TABLE steps ADD COLUMN IF NOT EXISTS why text;

CREATE INDEX IF NOT EXISTS steps_run_idx ON steps (run_id, idx);
CREATE INDEX IF NOT EXISTS steps_status_idx ON steps (status);
CREATE INDEX IF NOT EXISTS runs_user_idx ON runs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_run_idx ON audit_log (run_id);
