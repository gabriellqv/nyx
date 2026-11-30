-- Account balances become a projection maintained by the database from ledger postings.
--
-- Every customer-account ledger entry applies its amount to the account balance in the same
-- statement that inserts it (credits increase, debits decrease). Any other change to a balance is
-- rejected, so application code cannot update a balance without a matching ledger entry, and the
-- existing CHECK (balance >= 0) still rejects overdrafts at the moment the debit is posted.

CREATE FUNCTION apply_ledger_entry_to_account_balance()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW."account_id" IS NULL THEN
        RETURN NULL;
    END IF;

    PERFORM set_config('nyx.ledger_posting', 'on', true);
    UPDATE "accounts"
    SET "balance" = "balance" + CASE WHEN NEW."entry_type" = 'credit' THEN NEW."amount" ELSE -NEW."amount" END,
        "version" = "version" + 1,
        "updated_at" = CURRENT_TIMESTAMP
    WHERE "id" = NEW."account_id";
    PERFORM set_config('nyx.ledger_posting', 'off', true);

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ledger_entries_apply_account_balance"
AFTER INSERT ON "ledger_entries"
FOR EACH ROW EXECUTE FUNCTION apply_ledger_entry_to_account_balance();

CREATE FUNCTION guard_account_balance()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW."balance" <> 0 THEN
            RAISE EXCEPTION 'accounts are opened with a zero balance and funded through ledger postings'
                USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW."balance" IS DISTINCT FROM OLD."balance"
        AND COALESCE(current_setting('nyx.ledger_posting', true), 'off') <> 'on' THEN
        RAISE EXCEPTION 'account balances change only through ledger postings'
            USING ERRCODE = '55000';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "accounts_balance_guard"
BEFORE INSERT OR UPDATE OF "balance" ON "accounts"
FOR EACH ROW EXECUTE FUNCTION guard_account_balance();
