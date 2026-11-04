-- HUDA: схема базы религиозного контента (PostgreSQL)
-- Принцип: каждое религиозное утверждение связано с источником через source_references.
-- Неизвестные данные = NULL. Ничего не додумывать.

CREATE TYPE verification_status AS ENUM ('draft','review_required','verified','published');
CREATE TYPE source_type AS ENUM ('quran','tafsir','hadith','hadith_commentary','fiqh','usul_al_fiqh',
  'aqidah','seerah','history','fatwa','scholar','academic');
CREATE TYPE ruling_category AS ENUM ('fard','wajib','sunna_muakkada','sunna_ghayr_muakkada','mustahab',
  'mubah','makruh_tanzihan','makruh_tahriman','haram');
CREATE TYPE ruling_attribution AS ENUM ('abu_hanifa','abu_yusuf','muhammad_shaybani','mufta_bihi',
  'later_hanafi_scholar','contemporary_fatwa','other_madhhab','unattributed');

CREATE TABLE books (
  id TEXT PRIMARY KEY,
  title_ar TEXT, title_ru TEXT, title_translit TEXT NOT NULL,
  author_id TEXT, madhhab TEXT, genre source_type,
  author_death_year_h INT, -- хиджра; NULL если не подтверждено
  notes TEXT
);

CREATE TABLE scholars (
  id TEXT PRIMARY KEY,
  name_ar TEXT, name_ru TEXT NOT NULL, madhhab TEXT,
  birth_year_h INT, death_year_h INT,
  bio TEXT, verification_status verification_status NOT NULL DEFAULT 'draft'
);
ALTER TABLE books ADD FOREIGN KEY (author_id) REFERENCES scholars(id);

CREATE TABLE sources (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL, author TEXT, type source_type NOT NULL,
  madhhab_or_tradition TEXT, publisher TEXT, edition TEXT, year INT,
  volume TEXT, page TEXT, chapter TEXT,
  url TEXT, accessed_at DATE,
  is_primary BOOLEAN,            -- первичный источник или вторичный
  verification_status verification_status NOT NULL DEFAULT 'draft',
  book_id TEXT REFERENCES books(id)
);

CREATE TABLE courses  (id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT);
CREATE TABLE modules  (id TEXT PRIMARY KEY, course_id TEXT REFERENCES courses(id), position INT, title TEXT NOT NULL);
CREATE TABLE lessons  (
  id TEXT PRIMARY KEY, module_id TEXT REFERENCES modules(id), position INT,
  title TEXT NOT NULL, audience TEXT, learning_goal TEXT,
  verification_status verification_status NOT NULL DEFAULT 'draft'
);
CREATE TABLE lesson_sections (
  id TEXT PRIMARY KEY, lesson_id TEXT REFERENCES lessons(id), position INT,
  kind TEXT NOT NULL, -- simple_explanation | steps | hanafi_ruling | takeaways | mistakes | practice | extra
  body_md TEXT
);

CREATE TABLE quran_surahs (
  number INT PRIMARY KEY, name_ar TEXT NOT NULL, name_ru TEXT, verse_count INT,
  revelation_place TEXT, main_theme TEXT, lessons TEXT, verification_status verification_status NOT NULL DEFAULT 'draft'
);
CREATE TABLE quran_verses (
  id TEXT PRIMARY KEY, surah_number INT REFERENCES quran_surahs(number), ayah INT NOT NULL,
  text_ar TEXT NOT NULL,        -- ТОЛЬКО из импортированного проверенного источника
  translation_ru TEXT, translator TEXT, tafsir TEXT, tafsir_source_id TEXT REFERENCES sources(id),
  asbab_nuzul TEXT, source_id TEXT REFERENCES sources(id),
  UNIQUE (surah_number, ayah)
);

CREATE TABLE hadiths (
  id TEXT PRIMARY KEY,
  text_ar TEXT, text_ru TEXT,
  narrator TEXT,                -- сподвижник-передатчик
  collector TEXT,               -- составитель сборника
  collection TEXT, hadith_number TEXT, numbering_edition TEXT, book_name TEXT, chapter TEXT,
  grade TEXT, grade_authority TEXT, grade_source_id TEXT REFERENCES sources(id),
  grade_disagreement TEXT,
  source_url TEXT,
  verification_status verification_status NOT NULL DEFAULT 'draft'
);

CREATE TABLE duas (
  id TEXT PRIMARY KEY, category TEXT NOT NULL,
  text_ar TEXT, transliteration TEXT, translation_ru TEXT,
  hadith_id TEXT REFERENCES hadiths(id), quran_verse_id TEXT REFERENCES quran_verses(id),
  when_to_recite TEXT, confirmed_virtue TEXT, verification_status verification_status NOT NULL DEFAULT 'draft'
);
CREATE TABLE adhkar (
  id TEXT PRIMARY KEY, category TEXT NOT NULL, dua_id TEXT REFERENCES duas(id),
  repetitions INT,  -- только если подтверждено источником, иначе NULL
  repetitions_source_id TEXT REFERENCES sources(id)
);

CREATE TABLE fiqh_rulings (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  madhhab TEXT NOT NULL DEFAULT 'hanafi',
  ruling_type ruling_category,
  attribution ruling_attribution NOT NULL DEFAULT 'unattributed',
  ruling_text TEXT NOT NULL,
  scholar_name TEXT, book_title TEXT, volume TEXT, page TEXT, chapter TEXT,
  evidence_type TEXT,           -- quran | hadith | ijma | qiyas | not_stated_in_source
  evidence_reference TEXT,
  hadith_id TEXT REFERENCES hadiths(id),
  hadith_narrator TEXT, hadith_collector TEXT, hadith_number TEXT, hadith_grade TEXT, grade_authority TEXT,
  source_url TEXT,
  verification_status verification_status NOT NULL DEFAULT 'draft',
  review_notes TEXT
);
CREATE TABLE madhhab_positions (
  id TEXT PRIMARY KEY, ruling_id TEXT REFERENCES fiqh_rulings(id),
  madhhab TEXT NOT NULL, holder TEXT, position_text TEXT NOT NULL,
  source_id TEXT REFERENCES sources(id), verification_status verification_status NOT NULL DEFAULT 'draft'
);

CREATE TABLE source_references (   -- универсальная связь «утверждение -> источник»
  id BIGSERIAL PRIMARY KEY,
  entity_type TEXT NOT NULL,       -- lesson_section | fiqh_ruling | hadith | dua | biography | historical_event ...
  entity_id TEXT NOT NULL,
  source_id TEXT NOT NULL REFERENCES sources(id),
  locator TEXT,                    -- том/страница/глава/номер
  role TEXT                        -- primary | corroborating | grading | translation | commentary
);
CREATE INDEX ON source_references(entity_type, entity_id);

CREATE TABLE historical_events (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, date_text TEXT, summary TEXT,
  reliability TEXT, -- authentic | historical_report | disputed
  verification_status verification_status NOT NULL DEFAULT 'draft'
);
CREATE TABLE biographies (
  id TEXT PRIMARY KEY, scholar_id TEXT REFERENCES scholars(id), full_name TEXT NOT NULL,
  kind TEXT, -- sahabi | imam | scholar
  sections JSONB, verification_status verification_status NOT NULL DEFAULT 'draft'
);

CREATE TABLE quizzes   (id TEXT PRIMARY KEY, lesson_id TEXT REFERENCES lessons(id));
CREATE TABLE questions (id TEXT PRIMARY KEY, quiz_id TEXT REFERENCES quizzes(id), text TEXT NOT NULL, explanation TEXT);
CREATE TABLE answers   (id TEXT PRIMARY KEY, question_id TEXT REFERENCES questions(id), text TEXT NOT NULL, is_correct BOOLEAN NOT NULL);

CREATE TABLE content_reviews (
  id BIGSERIAL PRIMARY KEY,
  entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
  from_status verification_status, to_status verification_status NOT NULL,
  reviewer TEXT NOT NULL,          -- ответственный редактор / учёный
  notes TEXT, reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Контентная система (добавлено по требованию к управлению источниками):
-- каждый материал: название, текст, источник, ссылка, автор/переводчик, статус, дата проверки
ALTER TABLE sources  ADD COLUMN IF NOT EXISTS author_or_translator TEXT, ADD COLUMN IF NOT EXISTS license_notes TEXT, ADD COLUMN IF NOT EXISTS last_verified_at DATE;
ALTER TABLE hadiths  ADD COLUMN IF NOT EXISTS last_verified_at DATE;
ALTER TABLE fiqh_rulings ADD COLUMN IF NOT EXISTS last_verified_at DATE;
ALTER TABLE lessons  ADD COLUMN IF NOT EXISTS last_verified_at DATE;
ALTER TABLE quran_verses ADD COLUMN IF NOT EXISTS last_verified_at DATE, ADD COLUMN IF NOT EXISTS accessed_at DATE, ADD COLUMN IF NOT EXISTS source_url TEXT;
-- RAG: ИИ-помощник читает только записи со статусом verified/published.
