-- Each customer-account ledger entry records its position in the account history and the balance
-- right after it was applied. Both are assigned while the account row is locked by the balance
-- update, so they follow the order in which postings were applied, not the order of timestamps.

ALTER TABLE "ledger_entries" ADD COLUMN "account_sequence" BIGINT;
ALTER TABLE "ledger_entries" ADD COLUMN "balance_after" BIGINT;

-- Backfill existing history in creation order. Posted entries are immutable, so the guards are
-- suspended only for this one-time stamping of the new columns and restored right after. The
-- update touches neither amounts nor accounts, so the balancing check has nothing to re-verify.
ALTER TABLE "ledger_entries" DISABLE TRIGGER "ledger_entries_immutable";
ALTER TABLE "ledger_entries" DISABLE TRIGGER "ledger_entries_balanced_constraint";

WITH ordered AS (
    SELECT
        e."id",
        ROW_NUMBER() OVER w AS sequence,
        SUM(CASE WHEN e."entry_type" = 'credit' THEN e."amount" ELSE -e."amount" END) OVER w AS running_balance
    FROM "ledger_entries" e
    JOIN "ledger_transactions" t ON t."id" = e."transaction_id"
    WHERE e."account_id" IS NOT NULL
    WINDOW w AS (
        PARTITION BY e."account_id"
        ORDER BY t."created_at", e."created_at", e."transaction_id", e."sequence_number"
        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    )
)
UPDATE "ledger_entries" e
SET "account_sequence" = ordered.sequence, "balance_after" = ordered.running_balance
FROM ordered
WHERE e."id" = ordered."id";

ALTER TABLE "ledger_entries" ENABLE TRIGGER "ledger_entries_balanced_constraint";
ALTER TABLE "ledger_entries" ENABLE TRIGGER "ledger_entries_immutable";

-- The account version counts applied entries from now on.
UPDATE "accounts" a
SET "version" = COALESCE(
    (SELECT MAX(e."account_sequence") FROM "ledger_entries" e WHERE e."account_id" = a."id"),
    0
);

ALTER TABLE "ledger_entries"
ADD CONSTRAINT "ledger_entries_account_position_check" CHECK (
    ("account_id" IS NULL AND "account_sequence" IS NULL AND "balance_after" IS NULL)
    OR ("account_id" IS NOT NULL AND "account_sequence" IS NOT NULL AND "balance_after" IS NOT NULL)
);

CREATE UNIQUE INDEX "ledger_entries_account_id_account_sequence_key"
ON "ledger_entries"("account_id", "account_sequence");

-- Replace the AFTER trigger with a BEFORE trigger so the entry itself can be stamped.
DROP TRIGGER "ledger_entries_apply_account_balance" ON "ledger_entries";
DROP FUNCTION apply_ledger_entry_to_account_balance();

CREATE FUNCTION apply_ledger_entry_to_account_balance()
RETURNS TRIGGER AS $$
DECLARE
    resulting_balance BIGINT;
    resulting_version INTEGER;
BEGIN
    IF NEW."account_id" IS NULL THEN
        RETURN NEW;
    END IF;

    PERFORM set_config('nyx.ledger_posting', 'on', true);
    UPDATE "accounts"
    SET "balance" = "balance" + CASE WHEN NEW."entry_type" = 'credit' THEN NEW."amount" ELSE -NEW."amount" END,
        "version" = "version" + 1,
        "updated_at" = CURRENT_TIMESTAMP
    WHERE "id" = NEW."account_id"
    RETURNING "balance", "version" INTO resulting_balance, resulting_version;
    PERFORM set_config('nyx.ledger_posting', 'off', true);

    NEW."balance_after" := resulting_balance;
    NEW."account_sequence" := resulting_version;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ledger_entries_apply_account_balance"
BEFORE INSERT ON "ledger_entries"
FOR EACH ROW EXECUTE FUNCTION apply_ledger_entry_to_account_balance();
