-- HUDA 005: допустимые виды токенов задаёт код (verify_email, reset_password, recovery_code), а не CHECK в БД.
-- В базах, созданных старой миграцией (ветка с 002_security.sql), остался CHECK (kind IN ('verify_email','reset_password','change_email')):
-- из-за него включение 2FA падало с 500 (резервные коды не записывались). В чистых базах ограничения нет — команда ничего не делает.
ALTER TABLE user_tokens DROP CONSTRAINT IF EXISTS user_tokens_kind_check;
