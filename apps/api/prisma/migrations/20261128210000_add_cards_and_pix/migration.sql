CREATE TABLE "cards" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "card_number_masked" TEXT NOT NULL,
    "card_token" TEXT NOT NULL,
    "holder_name" TEXT NOT NULL,
    "expiration_date" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'virtual',
    "status" TEXT NOT NULL DEFAULT 'active',
    "blocked_by" TEXT,
    "cvv_failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "daily_limit" BIGINT NOT NULL DEFAULT 500000,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cards_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cards_type_check" CHECK ("type" IN ('virtual', 'physical')),
    CONSTRAINT "cards_status_check" CHECK ("status" IN ('active', 'blocked', 'cancelled')),
    CONSTRAINT "cards_blocked_by_check" CHECK (
        ("status" = 'blocked' AND "blocked_by" IN ('customer', 'operator', 'security'))
        OR ("status" <> 'blocked' AND "blocked_by" IS NULL)
    ),
    CONSTRAINT "cards_daily_limit_positive_check" CHECK ("daily_limit" > 0),
    CONSTRAINT "cards_cvv_failed_attempts_check" CHECK ("cvv_failed_attempts" >= 0),
    CONSTRAINT "cards_expiration_date_format_check" CHECK ("expiration_date" ~ '^(0[1-9]|1[0-2])/[0-9]{2}$')
);

CREATE TABLE "card_transactions" (
    "id" TEXT NOT NULL,
    "card_id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "merchant_name" TEXT NOT NULL,
    "merchant_category" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "decline_reason" TEXT,
    "ledger_transaction_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "card_transactions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "card_transactions_amount_positive_check" CHECK ("amount" > 0),
    CONSTRAINT "card_transactions_status_check" CHECK (
        ("status" = 'approved' AND "decline_reason" IS NULL AND "ledger_transaction_id" IS NOT NULL)
        OR ("status" = 'declined' AND "decline_reason" IS NOT NULL AND "ledger_transaction_id" IS NULL)
    )
);

CREATE TABLE "pix_keys" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "key_type" TEXT NOT NULL,
    "key_value" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "verification_code_hash" TEXT,
    "verification_expires_at" TIMESTAMP(3),
    "verification_attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pix_keys_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "pix_keys_key_type_check" CHECK ("key_type" IN ('cpf', 'email', 'phone', 'random')),
    CONSTRAINT "pix_keys_status_check" CHECK (
        ("status" = 'active' AND "verification_code_hash" IS NULL)
        OR ("status" = 'pending_verification' AND "verification_code_hash" IS NOT NULL AND "verification_expires_at" IS NOT NULL)
    ),
    CONSTRAINT "pix_keys_verification_attempts_check" CHECK ("verification_attempts" >= 0)
);

CREATE UNIQUE INDEX "cards_card_token_key" ON "cards"("card_token");
CREATE INDEX "cards_account_id_status_idx" ON "cards"("account_id", "status");

CREATE UNIQUE INDEX "card_transactions_card_id_idempotency_key_key"
ON "card_transactions"("card_id", "idempotency_key");
CREATE UNIQUE INDEX "card_transactions_ledger_transaction_id_key"
ON "card_transactions"("ledger_transaction_id");
CREATE INDEX "card_transactions_card_id_status_created_at_idx"
ON "card_transactions"("card_id", "status", "created_at");

CREATE UNIQUE INDEX "pix_keys_key_value_key" ON "pix_keys"("key_value");
CREATE INDEX "pix_keys_account_id_status_idx" ON "pix_keys"("account_id", "status");

ALTER TABLE "cards"
ADD CONSTRAINT "cards_account_id_fkey"
FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "card_transactions"
ADD CONSTRAINT "card_transactions_card_id_fkey"
FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "card_transactions"
ADD CONSTRAINT "card_transactions_ledger_transaction_id_fkey"
FOREIGN KEY ("ledger_transaction_id") REFERENCES "ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pix_keys"
ADD CONSTRAINT "pix_keys_account_id_fkey"
FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
