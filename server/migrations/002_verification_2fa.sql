-- HUDA 002: подтверждение email и двухфакторная аутентификация. Только добавления — существующие данные и контент не затрагиваются.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS totp_secret_enc text,                         -- секрет TOTP, зашифрован (AES-256-GCM)
  ADD COLUMN IF NOT EXISTS totp_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS totp_last_step bigint;                        -- последний использованный шаг: защита от повторного ввода кода

-- токены подтверждения email (в БД только SHA-256 хэш)
CREATE TABLE IF NOT EXISTS user_tokens (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_tokens_user ON user_tokens(user_id, kind);
