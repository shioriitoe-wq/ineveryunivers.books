-- InEveryUniverse: surveys and polls foundation.
-- Additive migration. Does not modify or delete existing project data.
-- Media binaries remain in Supabase Storage; this migration stores metadata only.

BEGIN;

-- ---------------------------------------------------------------------------
-- Surveys and polls
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS surveys (
    id BIGSERIAL PRIMARY KEY,
    title VARCHAR(240) NOT NULL,
    slug VARCHAR(220) NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    type VARCHAR(16) NOT NULL DEFAULT 'survey'
        CHECK (type IN ('survey', 'poll')),
    status VARCHAR(16) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'scheduled', 'active', 'closed', 'archived')),
    intro_content JSONB NOT NULL DEFAULT '{}'::jsonb,
    thank_you_content JSONB NOT NULL DEFAULT '{}'::jsonb,
    access_type VARCHAR(16) NOT NULL DEFAULT 'everyone'
        CHECK (access_type IN ('everyone', 'logged_in')),
    identity_mode VARCHAR(16) NOT NULL DEFAULT 'anonymous'
        CHECK (identity_mode IN ('anonymous', 'profile')),
    results_visibility VARCHAR(16) NOT NULL DEFAULT 'admin'
        CHECK (results_visibility IN ('admin', 'public', 'after_close')),
    allow_multiple_responses BOOLEAN NOT NULL DEFAULT FALSE,
    starts_at TIMESTAMPTZ NULL,
    ends_at TIMESTAMPTZ NULL,
    created_by BIGINT NULL REFERENCES app_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_surveys_public_status_dates
    ON surveys (status, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_surveys_created_by
    ON surveys (created_by);

-- ---------------------------------------------------------------------------
-- Questions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS survey_questions (
    id BIGSERIAL PRIMARY KEY,
    survey_id BIGINT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    question_type VARCHAR(24) NOT NULL
        CHECK (question_type IN (
            'single', 'multiple', 'short', 'long',
            'rating', 'scale', 'yesno', 'media_choice'
        )),
    is_required BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (id, survey_id)
);

CREATE INDEX IF NOT EXISTS idx_survey_questions_survey_order
    ON survey_questions (survey_id, sort_order, id);

-- ---------------------------------------------------------------------------
-- Answer options
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS survey_options (
    id BIGSERIAL PRIMARY KEY,
    question_id BIGINT NOT NULL REFERENCES survey_questions(id) ON DELETE CASCADE,
    label TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_survey_options_question_order
    ON survey_options (question_id, sort_order, id);

-- ---------------------------------------------------------------------------
-- Responses. respondent_mode is a snapshot so deleting/deactivating an account
-- cannot silently turn a profile response into an anonymous response.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS survey_responses (
    id BIGSERIAL PRIMARY KEY,
    survey_id BIGINT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
    user_id BIGINT NULL REFERENCES app_users(id) ON DELETE SET NULL,
    respondent_mode VARCHAR(16) NOT NULL
        CHECK (respondent_mode IN ('anonymous', 'profile')),
    status VARCHAR(16) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'submitted')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    submitted_at TIMESTAMPTZ NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
        (respondent_mode = 'anonymous' AND user_id IS NULL)
        OR respondent_mode = 'profile'
    ),
    CHECK (
        (status = 'draft' AND submitted_at IS NULL)
        OR (status = 'submitted' AND submitted_at IS NOT NULL)
    ),
    UNIQUE (id, survey_id)
);

CREATE INDEX IF NOT EXISTS idx_survey_responses_survey_status
    ON survey_responses (survey_id, status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_survey_responses_user_survey
    ON survey_responses (user_id, survey_id)
    WHERE user_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Answers. survey_id is intentionally repeated to enforce that a response
-- and its question always belong to the same survey.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS survey_answers (
    id BIGSERIAL PRIMARY KEY,
    response_id BIGINT NOT NULL,
    survey_id BIGINT NOT NULL,
    question_id BIGINT NOT NULL,
    text_value TEXT NULL,
    number_value NUMERIC(12, 4) NULL,
    boolean_value BOOLEAN NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_survey_answers_response
        FOREIGN KEY (response_id, survey_id)
        REFERENCES survey_responses(id, survey_id) ON DELETE CASCADE,
    CONSTRAINT fk_survey_answers_question
        FOREIGN KEY (question_id, survey_id)
        REFERENCES survey_questions(id, survey_id) ON DELETE CASCADE,
    UNIQUE (response_id, question_id),
    UNIQUE (id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_survey_answers_question
    ON survey_answers (question_id);

-- ---------------------------------------------------------------------------
-- Selected options. Composite FK guarantees that an option belongs to the
-- same question as the answer; duplicate selections are prevented.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS survey_answer_options (
    answer_id BIGINT NOT NULL,
    question_id BIGINT NOT NULL,
    option_id BIGINT NOT NULL,
    PRIMARY KEY (answer_id, option_id),
    FOREIGN KEY (answer_id, question_id)
        REFERENCES survey_answers(id, question_id) ON DELETE CASCADE,
    FOREIGN KEY (option_id, question_id)
        REFERENCES survey_options(id, question_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_survey_answer_options_option
    ON survey_answer_options (option_id);

-- ---------------------------------------------------------------------------
-- Media metadata. Binary files are stored in Supabase Storage, not PostgreSQL.
-- Exactly one owner is allowed: survey, question, or answer option.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS survey_media (
    id BIGSERIAL PRIMARY KEY,
    survey_id BIGINT NULL REFERENCES surveys(id) ON DELETE CASCADE,
    question_id BIGINT NULL REFERENCES survey_questions(id) ON DELETE CASCADE,
    option_id BIGINT NULL REFERENCES survey_options(id) ON DELETE CASCADE,
    media_type VARCHAR(12) NOT NULL
        CHECK (media_type IN ('image', 'video', 'audio')),
    source_type VARCHAR(16) NOT NULL
        CHECK (source_type IN ('upload', 'external_url', 'embed')),
    storage_key TEXT NULL,
    external_url TEXT NULL,
    embed_provider VARCHAR(40) NULL,
    title TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    mime_type VARCHAR(120) NULL,
    file_size BIGINT NULL CHECK (file_size IS NULL OR file_size >= 0),
    duration_seconds INTEGER NULL CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    placement VARCHAR(16) NOT NULL
        CHECK (placement IN ('intro', 'question', 'option', 'thank_you')),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (num_nonnulls(survey_id, question_id, option_id) = 1),
    CHECK (
        (source_type = 'upload' AND storage_key IS NOT NULL AND external_url IS NULL)
        OR (source_type IN ('external_url', 'embed') AND external_url IS NOT NULL AND storage_key IS NULL)
    ),
    CHECK (
        (placement IN ('intro', 'thank_you') AND survey_id IS NOT NULL)
        OR (placement = 'question' AND question_id IS NOT NULL)
        OR (placement = 'option' AND option_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_survey_media_survey
    ON survey_media (survey_id, placement, sort_order)
    WHERE survey_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_survey_media_question
    ON survey_media (question_id, sort_order)
    WHERE question_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_survey_media_option
    ON survey_media (option_id, sort_order)
    WHERE option_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_survey_media_storage_key
    ON survey_media (storage_key)
    WHERE storage_key IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Opaque tokens. Store only hashes; raw tokens are returned once to the client.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS survey_response_tokens (
    id BIGSERIAL PRIMARY KEY,
    response_id BIGINT NOT NULL REFERENCES survey_responses(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    token_type VARCHAR(16) NOT NULL
        CHECK (token_type IN ('resume', 'respondent')),
    expires_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_survey_response_tokens_response
    ON survey_response_tokens (response_id, token_type);
CREATE INDEX IF NOT EXISTS idx_survey_response_tokens_expiry
    ON survey_response_tokens (expires_at)
    WHERE expires_at IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Dedicated permission. Owner and admin can manage surveys; moderators and
-- members do not receive this permission automatically.
-- ---------------------------------------------------------------------------
INSERT INTO app_permissions (permission_key, label, description)
VALUES (
    'surveys.manage',
    'Spravovat dotazníky a ankety',
    'Vytváření, úprava, publikování a vyhodnocování dotazníků a anket.'
)
ON CONFLICT (permission_key) DO UPDATE
SET label = EXCLUDED.label,
    description = EXCLUDED.description;

INSERT INTO app_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM app_roles r
JOIN app_permissions p ON p.permission_key = 'surveys.manage'
WHERE r.role_key IN ('owner', 'admin')
ON CONFLICT DO NOTHING;

COMMIT;
