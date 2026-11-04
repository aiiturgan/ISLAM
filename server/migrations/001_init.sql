-- HUDA: схема приложения (PostgreSQL). Согласована с content/schema/schema.sql, упрощена под сайт.
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  display_name  text,
  role          text NOT NULL DEFAULT 'user' CHECK (role IN ('user','editor','admin')),
  locale        text NOT NULL DEFAULT 'ru',
  theme_pref    text NOT NULL DEFAULT 'system' CHECK (theme_pref IN ('system','light','dark')),
  is_active     boolean NOT NULL DEFAULT true,
  failed_logins int NOT NULL DEFAULT 0,
  locked_until  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE modules (
  id text PRIMARY KEY, position int NOT NULL, title text NOT NULL, description text,
  kind text NOT NULL DEFAULT 'lessons',      -- lessons | quran | duas | adhkar | hadith | people
  is_fiqh boolean NOT NULL DEFAULT false,
  verification_status text NOT NULL DEFAULT 'draft' CHECK (verification_status IN ('draft','review_required','verified','published')),
  published boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE lessons (
  id text PRIMARY KEY, module_id text NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  position int NOT NULL, title text NOT NULL, goal text, audience text,
  body jsonb NOT NULL DEFAULT '{}',
  verification_status text NOT NULL DEFAULT 'draft' CHECK (verification_status IN ('draft','review_required','verified','published')),
  published boolean NOT NULL DEFAULT true,
  last_verified_at date, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON lessons(module_id, position);
CREATE TABLE quiz_questions (
  id serial PRIMARY KEY, lesson_id text NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  position int NOT NULL, question text NOT NULL, options jsonb NOT NULL, correct_index int NOT NULL, explanation text
);
CREATE INDEX ON quiz_questions(lesson_id, position);

CREATE TABLE quran_surahs (
  number int PRIMARY KEY, name_ar text NOT NULL, name_translit text, name_ru text, verse_count int NOT NULL,
  revelation_place text, revelation_order int, verification_status text NOT NULL DEFAULT 'review_required'
);
CREATE TABLE quran_verses (
  id text PRIMARY KEY, surah_number int NOT NULL REFERENCES quran_surahs(number), ayah int NOT NULL,
  text_ar text NOT NULL, translation_ru text, translator text, source_url text,
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('russian', coalesce(translation_ru,''))) STORED,
  UNIQUE (surah_number, ayah)
);
CREATE INDEX quran_verses_tsv ON quran_verses USING gin(tsv);

CREATE TABLE hadiths (
  id text PRIMARY KEY, topic_id text, topic_title text, collection text, collector text, hadith_number text,
  narrator text, narrator_note text, text_ar text, text_en text, text_ru text, gist_ru text,
  grades jsonb NOT NULL DEFAULT '[]', grade_disagreement boolean NOT NULL DEFAULT false, grade_note text,
  source_url text, numbering_edition text,
  verification_status text NOT NULL DEFAULT 'review_required' CHECK (verification_status IN ('draft','review_required','verified','published')),
  review_notes text, last_verified_at date
);
CREATE TABLE duas (
  id text PRIMARY KEY, category text NOT NULL, kind text, text_ar text, transliteration text, translation_ru text,
  source_id text, collection text, collector text, hadith_number text, narrator text, grades jsonb,
  grade_disagreement boolean DEFAULT false, when_to_recite text, confirmed_virtue text, repetitions int,
  source_url text, review_notes text,
  verification_status text NOT NULL DEFAULT 'review_required' CHECK (verification_status IN ('draft','review_required','verified','published'))
);
CREATE TABLE adhkar_groups (
  id text PRIMARY KEY, category text NOT NULL, dua_ids jsonb NOT NULL DEFAULT '[]', repetitions jsonb DEFAULT '{}',
  note text, verification_status text NOT NULL DEFAULT 'review_required'
);
CREATE TABLE fiqh_rulings (
  id text PRIMARY KEY, lesson_id text, topic text, madhhab text NOT NULL DEFAULT 'hanafi', ruling_type text, attribution text,
  ruling_text text NOT NULL, evidence_type text, evidence_reference text, scholar_name text, book_title text, volume text, page text, chapter text,
  other_madhhabs jsonb, source_url text, review_notes text,
  verification_status text NOT NULL DEFAULT 'review_required' CHECK (verification_status IN ('draft','review_required','verified','published'))
);
CREATE TABLE biographies (
  id text PRIMARY KEY, kind text NOT NULL, position int, name_ru text NOT NULL, full_name text, data jsonb NOT NULL DEFAULT '{}',
  verification_status text NOT NULL DEFAULT 'review_required'
);
CREATE TABLE sources (
  id text PRIMARY KEY, title text NOT NULL, author text, type text, madhhab text, level text, url text, notes text,
  verification_status text NOT NULL DEFAULT 'draft'
);

-- База для RAG: фрагменты материалов с источником и статусом проверки
CREATE TABLE knowledge_chunks (
  id serial PRIMARY KEY, ref_type text NOT NULL, ref_id text NOT NULL, title text NOT NULL, body text NOT NULL, body_ar text,
  source_label text, source_url text, link text,
  verification_status text NOT NULL DEFAULT 'review_required',
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('russian', title || ' ' || body) || to_tsvector('simple', coalesce(body_ar,''))) STORED
);
CREATE INDEX knowledge_chunks_tsv ON knowledge_chunks USING gin(tsv);
CREATE UNIQUE INDEX knowledge_chunks_ref ON knowledge_chunks(ref_type, ref_id);

-- Пользовательские данные (всегда с user_id)
CREATE TABLE user_progress (
  user_id uuid REFERENCES users(id) ON DELETE CASCADE, lesson_id text REFERENCES lessons(id) ON DELETE CASCADE,
  completed boolean NOT NULL DEFAULT false, completed_at timestamptz, last_viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id)
);
CREATE TABLE quiz_results (
  id serial PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, lesson_id text NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  score int NOT NULL, total int NOT NULL, answers jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON quiz_results(user_id, created_at DESC);
CREATE TABLE favorites (
  user_id uuid REFERENCES users(id) ON DELETE CASCADE, ref_type text NOT NULL, ref_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ref_type, ref_id)
);
CREATE TABLE activity (
  id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, type text NOT NULL, ref_id text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON activity(user_id, created_at DESC);
CREATE TABLE prayer_log (
  user_id uuid REFERENCES users(id) ON DELETE CASCADE, day date NOT NULL, prayer text NOT NULL CHECK (prayer IN ('fajr','dhuhr','asr','maghrib','isha')),
  done boolean NOT NULL DEFAULT true, PRIMARY KEY (user_id, day, prayer)
);
CREATE TABLE chat_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE chat_messages (
  id bigserial PRIMARY KEY, conversation_id uuid NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant')), content text NOT NULL, sources jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON chat_messages(conversation_id, id);

-- Администрирование
CREATE TABLE content_reviews (
  id bigserial PRIMARY KEY, entity_type text NOT NULL, entity_id text NOT NULL, from_status text, to_status text NOT NULL,
  reviewer_id uuid REFERENCES users(id) ON DELETE SET NULL, notes text, reviewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE audit_log (
  id bigserial PRIMARY KEY, user_id uuid REFERENCES users(id) ON DELETE SET NULL, action text NOT NULL, entity text, entity_id text,
  details jsonb, ip text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON audit_log(created_at DESC);
CREATE TABLE settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO settings(key, value) VALUES
  ('ai', '{"enabled": true, "model": "claude-sonnet-5-5", "min_status": "review_required", "max_tokens": 1200}'::jsonb);
