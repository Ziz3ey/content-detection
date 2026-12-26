const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const { resolveDatabasePath } = require("../config/database-config");
const { SCHEMA_SQL } = require("./schema");

function initializeDatabase(databasePath = resolveDatabasePath()) {
  if (databasePath !== ":memory:") {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }

  const database = new Database(databasePath);
  database.pragma("foreign_keys = ON");
  database.exec(SCHEMA_SQL);
  const columns = database.pragma("table_info(scans)");
  if (!columns.some((column) => column.name === "crawl_metadata")) {
    database.exec("ALTER TABLE scans ADD COLUMN crawl_metadata TEXT");
  }
  if (!columns.some((column) => column.name === "scan_source")) {
    database.exec("ALTER TABLE scans ADD COLUMN scan_source TEXT NOT NULL DEFAULT 'MANUAL'");
  }
  if (!columns.some((column) => column.name === "officer_email")) {
    database.exec("ALTER TABLE scans ADD COLUMN officer_email TEXT");
  }
  if (!columns.some((column) => column.name === "initiated_by")) {
    database.exec("ALTER TABLE scans ADD COLUMN initiated_by TEXT");
  }
  if (!columns.some((column) => column.name === "source_html")) {
    database.exec("ALTER TABLE scans ADD COLUMN source_html TEXT");
  }
  if (!columns.some((column) => column.name === "exception_id")) {
    database.exec("ALTER TABLE scans ADD COLUMN exception_id TEXT");
  }
  if (!columns.some((column) => column.name === "exception_info")) {
    database.exec("ALTER TABLE scans ADD COLUMN exception_info TEXT");
  }
  database.exec("CREATE INDEX IF NOT EXISTS scans_scan_source_idx ON scans(scan_source)");
  database.exec("CREATE INDEX IF NOT EXISTS scans_officer_email_idx ON scans(officer_email)");
  database.exec("CREATE INDEX IF NOT EXISTS scans_initiated_by_idx ON scans(initiated_by)");
  database.exec("CREATE INDEX IF NOT EXISTS scans_exception_id_idx ON scans(exception_id)");

  const scheduleColumns = database.pragma("table_info(schedules)");
  if (!scheduleColumns.some((column) => column.name === "cron")) {
    database.exec("ALTER TABLE schedules ADD COLUMN cron TEXT");
  }
  if (!scheduleColumns.some((column) => column.name === "recipient_email")) {
    database.exec("ALTER TABLE schedules ADD COLUMN recipient_email TEXT");
  }
  if (!scheduleColumns.some((column) => column.name === "target_category")) {
    database.exec("ALTER TABLE schedules ADD COLUMN target_category TEXT");
  }

  database.pragma("user_version = 5");
  return database;
}

module.exports = { initializeDatabase };
