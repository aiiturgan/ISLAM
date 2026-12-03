-- HUDA 003: восстановление пароля. Только добавление: момент последней смены пароля (старые сессии после сброса становятся недействительными).
-- Токены сброса хранятся в user_tokens (миграция 002, kind='reset_password', только SHA-256 хэш).
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at timestamptz;
