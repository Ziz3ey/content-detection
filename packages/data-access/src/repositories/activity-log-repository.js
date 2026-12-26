const { randomUUID } = require("node:crypto");

class ActivityLogDataAccessError extends Error {
  constructor(message, cause) {
    super(message, { cause });
    this.name = "ActivityLogDataAccessError";
  }
}

function mapLogRow(row) {
  if (!row) return null;
  let metadata = null;
  if (row.metadata) {
    try {
      metadata = JSON.parse(row.metadata);
    } catch {
      metadata = null;
    }
  }
  return {
    id: row.id,
    actorUsername: row.actor_username || null,
    actorRole: row.actor_role || null,
    actorEmail: row.actor_email || null,
    action: row.action,
    targetType: row.target_type || null,
    targetId: row.target_id || null,
    description: row.description,
    metadata,
    ipAddress: row.ip_address || null,
    userAgent: row.user_agent || null,
    createdAt: row.created_at,
  };
}

class ActivityLogRepository {
  constructor(database) {
    this.database = database;
    this.insertStatement = database.prepare(`
      INSERT INTO activity_logs (
        id, actor_username, actor_role, actor_email,
        action, target_type, target_id, description,
        metadata, ip_address, user_agent, created_at
      ) VALUES (
        @id, @actorUsername, @actorRole, @actorEmail,
        @action, @targetType, @targetId, @description,
        @metadata, @ipAddress, @userAgent, @createdAt
      )
    `);
  }

  record({
    actorUsername = null,
    actorRole = null,
    actorEmail = null,
    action,
    targetType = null,
    targetId = null,
    description,
    metadata = null,
    ipAddress = null,
    userAgent = null,
    createdAt = new Date().toISOString(),
  }) {
    if (!action || typeof action !== "string") return null;
    const record = {
      id: randomUUID(),
      actorUsername: actorUsername ? String(actorUsername).slice(0, 128) : null,
      actorRole: actorRole ? String(actorRole).slice(0, 32) : null,
      actorEmail: actorEmail ? String(actorEmail).slice(0, 254) : null,
      action: action.slice(0, 64),
      targetType: targetType ? String(targetType).slice(0, 64) : null,
      targetId: targetId ? String(targetId).slice(0, 255) : null,
      description: String(description || action).slice(0, 1000),
      metadata: metadata ? JSON.stringify(metadata) : null,
      ipAddress: ipAddress ? String(ipAddress).slice(0, 128) : null,
      userAgent: userAgent ? String(userAgent).slice(0, 512) : null,
      createdAt,
    };

    try {
      this.insertStatement.run(record);
      return {
        ...record,
        metadata: metadata || null,
      };
    } catch (error) {
      throw new ActivityLogDataAccessError("Gagal mencatat log aktivitas.", error);
    }
  }

  findRecent({ limit = 100, actorUsername = null, action = null, targetType = null } = {}) {
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
    const conditions = [];
    const params = [];

    if (actorUsername && String(actorUsername).trim()) {
      conditions.push("lower(actor_username) = lower(?)");
      params.push(String(actorUsername).trim());
    }
    if (action && String(action).trim()) {
      conditions.push("action = ?");
      params.push(String(action).trim());
    }
    if (targetType && String(targetType).trim()) {
      conditions.push("target_type = ?");
      params.push(String(targetType).trim());
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const sql = `SELECT * FROM activity_logs ${whereClause} ORDER BY created_at DESC LIMIT ?`;
    params.push(safeLimit);

    try {
      return this.database.prepare(sql).all(...params).map(mapLogRow);
    } catch (error) {
      throw new ActivityLogDataAccessError("Gagal membaca log aktivitas.", error);
    }
  }
}

module.exports = {
  ActivityLogRepository,
  ActivityLogDataAccessError,
};
