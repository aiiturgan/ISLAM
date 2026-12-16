-- HUDA 004: активация после подтверждения email и отзыв сессий при выходе. Только добавления.
-- verification_required=false у всех существующих аккаунтов: они продолжают входить как раньше.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS verification_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS session_version int NOT NULL DEFAULT 0;
