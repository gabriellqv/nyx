-- Customer accounts do not support overdraft. Every debit path checks funds under a row lock;
-- this constraint is the last line of defense if an application path ever misses that check.
ALTER TABLE "accounts"
ADD CONSTRAINT "accounts_balance_non_negative_check" CHECK ("balance" >= 0);
