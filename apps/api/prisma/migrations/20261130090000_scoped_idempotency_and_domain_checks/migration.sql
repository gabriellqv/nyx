-- Idempotency keys identify a retry of one operation on one account, not a value that must be
-- unique across every customer. Scoping them prevents collisions between customers and stops a
-- conflict response from revealing that another customer used the same key.
DROP INDEX "transfers_idempotency_key_key";
CREATE UNIQUE INDEX "transfers_source_account_id_idempotency_key_key"
ON "transfers"("source_account_id", "idempotency_key");

DROP INDEX "deposits_idempotency_key_key";
CREATE UNIQUE INDEX "deposits_account_id_idempotency_key_key"
ON "deposits"("account_id", "idempotency_key");

DROP INDEX "payments_idempotency_key_key";
CREATE UNIQUE INDEX "payments_destination_account_id_idempotency_key_key"
ON "payments"("destination_account_id", "idempotency_key");

-- A transfer has at most one reversal ("transfer_reversals_transfer_id_key"), so the reversal key is
-- already scoped to its transfer.
DROP INDEX "transfer_reversals_idempotency_key_key";

-- Domain values enforced by the database, matching the API contracts.
ALTER TABLE "customers"
ADD CONSTRAINT "customers_status_check" CHECK ("status" IN ('active', 'suspended', 'closed'));

ALTER TABLE "users"
ADD CONSTRAINT "users_role_check" CHECK ("role" IN ('user', 'admin', 'auditor'));

ALTER TABLE "accounts"
ADD CONSTRAINT "accounts_status_check" CHECK ("status" IN ('active', 'frozen', 'closed')),
ADD CONSTRAINT "accounts_type_check" CHECK ("type" IN ('checking', 'savings', 'internal')),
ADD CONSTRAINT "accounts_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "transfers"
ADD CONSTRAINT "transfers_amount_positive_check" CHECK ("amount" > 0),
ADD CONSTRAINT "transfers_distinct_accounts_check" CHECK ("source_account_id" <> "destination_account_id"),
ADD CONSTRAINT "transfers_status_check" CHECK ("status" IN ('pending', 'posted', 'failed', 'reversed')),
ADD CONSTRAINT "transfers_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "transfer_reversals"
ADD CONSTRAINT "transfer_reversals_reason_check" CHECK (length(btrim("reason")) >= 3);

ALTER TABLE "deposits"
ADD CONSTRAINT "deposits_amount_positive_check" CHECK ("amount" > 0),
ADD CONSTRAINT "deposits_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "payments"
ADD CONSTRAINT "payments_amount_positive_check" CHECK ("amount" > 0),
ADD CONSTRAINT "payments_status_check" CHECK ("status" IN ('pending', 'completed', 'failed')),
ADD CONSTRAINT "payments_method_check" CHECK ("method" IN ('pix', 'credit_card', 'bank_transfer')),
ADD CONSTRAINT "payments_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "ledger_accounts"
ADD CONSTRAINT "ledger_accounts_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "ledger_entries"
ADD CONSTRAINT "ledger_entries_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "card_transactions"
ADD CONSTRAINT "card_transactions_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "outbox_events"
ADD CONSTRAINT "outbox_events_status_check" CHECK ("status" IN ('pending', 'processing', 'published', 'failed')),
ADD CONSTRAINT "outbox_events_retries_check" CHECK ("retry_count" >= 0 AND "max_retries" > 0);

ALTER TABLE "webhook_endpoints"
ADD CONSTRAINT "webhook_endpoints_status_check" CHECK ("status" IN ('active', 'disabled'));

ALTER TABLE "webhook_deliveries"
ADD CONSTRAINT "webhook_deliveries_status_check" CHECK ("status" IN ('pending', 'processing', 'success', 'failed')),
ADD CONSTRAINT "webhook_deliveries_attempts_check" CHECK ("attempts" >= 0);

ALTER TABLE "reconciliation_logs"
ADD CONSTRAINT "reconciliation_logs_status_check" CHECK ("status" IN ('balanced', 'discrepant'));
