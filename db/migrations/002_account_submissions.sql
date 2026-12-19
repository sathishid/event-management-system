ALTER TABLE submissions
  ADD COLUMN IF NOT EXISTS account_user_id uuid REFERENCES app_users(id);

CREATE UNIQUE INDEX IF NOT EXISTS submissions_event_account_active_idx
  ON submissions (event_id, account_user_id)
  WHERE account_user_id IS NOT NULL AND status <> 'failed';
