-- Birth date collected during self-service onboarding to confirm the applicant is an adult.
-- Nullable because customers registered by operators may not have it.
ALTER TABLE "customers" ADD COLUMN "birth_date" DATE;
