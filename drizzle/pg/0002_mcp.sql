-- MCP (docs/MCP.md): lima tabel baru, tidak mengubah tabel lama. Aman dijalankan ulang.
CREATE TABLE IF NOT EXISTS "mcp_audit" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"at" bigint NOT NULL,
	"user_id" varchar(191) NOT NULL,
	"door" varchar(8) NOT NULL,
	"client_name" varchar(120) NOT NULL,
	"tool" varchar(64) NOT NULL,
	"kind" varchar(8) NOT NULL,
	"ok" smallint NOT NULL,
	"detail" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mcp_clients" (
	"client_id" varchar(100) PRIMARY KEY NOT NULL,
	"name" varchar(120) NOT NULL,
	"redirect_uris" text NOT NULL,
	"created_at" bigint NOT NULL,
	"last_used_at" bigint
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mcp_codes" (
	"hash" varchar(64) PRIMARY KEY NOT NULL,
	"kind" varchar(4) NOT NULL,
	"user_id" varchar(191) NOT NULL,
	"request" text NOT NULL,
	"expires_at" bigint NOT NULL,
	"used_at" bigint,
	"used_by" varchar(36)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mcp_grants" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"user_id" varchar(191) NOT NULL,
	"door" varchar(8) NOT NULL,
	"client_id" varchar(100) NOT NULL,
	"client_name" varchar(120) NOT NULL,
	"redirect_host" varchar(255) NOT NULL,
	"scope" varchar(120) NOT NULL,
	"resource" varchar(500) NOT NULL,
	"created_at" bigint NOT NULL,
	"last_used_at" bigint,
	"revoked_at" bigint,
	"revoked_reason" varchar(20)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mcp_tokens" (
	"hash" varchar(64) PRIMARY KEY NOT NULL,
	"grant_id" varchar(36) NOT NULL,
	"kind" varchar(8) NOT NULL,
	"created_at" bigint NOT NULL,
	"expires_at" bigint NOT NULL,
	"rotated_at" bigint,
	"rotated_by" varchar(36)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mcp_audit_at_idx" ON "mcp_audit" USING btree ("at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mcp_audit_user_id_idx" ON "mcp_audit" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mcp_grants_user_id_idx" ON "mcp_grants" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mcp_tokens_grant_id_idx" ON "mcp_tokens" USING btree ("grant_id");