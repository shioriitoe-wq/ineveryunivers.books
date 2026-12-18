-- Add beta-tester-only audience for surveys.
-- Access is enforced using the existing beta.features.access permission.
ALTER TABLE surveys
    DROP CONSTRAINT IF EXISTS surveys_access_type_check;

ALTER TABLE surveys
    ADD CONSTRAINT surveys_access_type_check
    CHECK (access_type IN ('everyone', 'logged_in', 'beta_testers'));
