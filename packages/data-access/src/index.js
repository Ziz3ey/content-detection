const { resolveDatabasePath } = require("./config/database-config");
const { initializeDatabase } = require("./db/database");
const {
  DataAccessError,
  DataValidationError,
  ScanRepository,
} = require("./repositories/scan-repository");
const {
  DataAccessError: SiteDataAccessError,
  DataValidationError: SiteDataValidationError,
  SiteRepository,
} = require("./repositories/site-repository");
const {
  ScheduleDataAccessError,
  ScheduleDataValidationError,
  ScheduleRepository,
  computeNextRunAt,
} = require("./repositories/schedule-repository");
const {
  NotificationDataAccessError,
  NotificationDataValidationError,
  NotificationRepository,
} = require("./repositories/notification-repository");
const {
  ScanJobDataAccessError,
  ScanJobDataValidationError,
  ScanJobRepository,
} = require("./repositories/scan-job-repository");
const {
  AuthDataAccessError,
  AuthDataValidationError,
  AuthRepository,
} = require("./repositories/auth-repository");
const {
  UserDataAccessError,
  UserDataValidationError,
  UserRepository,
} = require("./repositories/user-repository");
const {
  ActivityLogDataAccessError,
  ActivityLogRepository,
} = require("./repositories/activity-log-repository");
const {
  ExceptionDataAccessError,
  ExceptionDataValidationError,
  ExceptionRepository,
  urlForComparison,
} = require("./repositories/exception-repository");
const {
  SITE_CATEGORIES,
  TARGET_CATEGORIES,
  classifySiteCategory,
} = require("./utils/site-category");

function createDataAccess(databasePath = resolveDatabasePath()) {
  const database = initializeDatabase(databasePath);
  return {
    database,
    sites: new SiteRepository(database),
    scans: new ScanRepository(database),
    schedules: new ScheduleRepository(database),
    notifications: new NotificationRepository(database),
    scanJobs: new ScanJobRepository(database),
    auth: new AuthRepository(database),
    users: new UserRepository(database),
    activityLogs: new ActivityLogRepository(database),
    exceptions: new ExceptionRepository(database),
    close: () => database.close(),
  };
}

module.exports = {
  createDataAccess,
  DataAccessError,
  DataValidationError,
  SiteRepository,
  SiteDataAccessError,
  SiteDataValidationError,
  ScheduleRepository,
  ScheduleDataAccessError,
  ScheduleDataValidationError,
  NotificationRepository,
  NotificationDataAccessError,
  NotificationDataValidationError,
  ScanJobRepository,
  ScanJobDataAccessError,
  ScanJobDataValidationError,
  AuthRepository,
  AuthDataAccessError,
  AuthDataValidationError,
  UserRepository,
  UserDataAccessError,
  UserDataValidationError,
  ActivityLogRepository,
  ActivityLogDataAccessError,
  ExceptionRepository,
  ExceptionDataAccessError,
  ExceptionDataValidationError,
  urlForComparison,
  SITE_CATEGORIES,
  TARGET_CATEGORIES,
  classifySiteCategory,
  computeNextRunAt,
  initializeDatabase,
  resolveDatabasePath,
  ScanRepository,
};
