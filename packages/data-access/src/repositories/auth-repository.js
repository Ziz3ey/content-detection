const SCRYPT_HASH_REGEX =
  /^scrypt\$(?:N=\d+,r=\d+,p=\d+\$)?[a-f0-9]{32,128}\$[a-f0-9]{128}$/i;

class AuthDataValidationError extends TypeError {
  constructor(message) {
    super(message);
    this.name = "AuthDataValidationError";
  }
}

class AuthDataAccessError extends Error {
  constructor(message, cause) {
    super(message, { cause });
    this.name = "AuthDataAccessError";
  }
}

function mapTokenRow(row) {
  if (!row) return null;
  return {
    tokenHash: row.token_hash,
    username: row.username,
    email: row.email,
    expiresAt: row.expires_at,
    usedAt: row.used_at,
    createdAt: row.created_at,
  };
}

class AuthRepository {
  constructor(database) {
    this.database = database;
    this.getCredentialStatement = database.prepare(
      "SELECT username, password_hash, updated_at FROM auth_credentials WHERE username = ?",
    );
    this.upsertCredentialStatement = database.prepare(`
      INSERT INTO auth_credentials (username, password_hash, updated_at)
      VALUES (@username, @passwordHash, @updatedAt)
      ON CONFLICT(username) DO UPDATE SET
        password_hash = excluded.password_hash,
        updated_at = excluded.updated_at
    `);
    this.insertResetTokenStatement = database.prepare(`
      INSERT INTO password_reset_tokens (
        token_hash, username, email, expires_at, used_at, created_at
      ) VALUES (
        @tokenHash, @username, @email, @expiresAt, NULL, @createdAt
      )
    `);
    this.findResetTokenStatement = database.prepare(
      "SELECT * FROM password_reset_tokens WHERE token_hash = ?",
    );
    this.markTokenUsedStatement = database.prepare(`
      UPDATE password_reset_tokens
      SET used_at = @usedAt
      WHERE token_hash = @tokenHash AND used_at IS NULL
    `);
    this.invalidateUserTokensStatement = database.prepare(`
      UPDATE password_reset_tokens
      SET used_at = @usedAt
      WHERE username = @username AND used_at IS NULL
    `);
    this.deleteTokenStatement = database.prepare(
      "DELETE FROM password_reset_tokens WHERE token_hash = ?",
    );
    this.pruneExpiredTokensStatement = database.prepare(
      "DELETE FROM password_reset_tokens WHERE expires_at <= ? OR used_at IS NOT NULL",
    );
  }

  getCredential(username) {
    if (typeof username !== "string" || username.trim().length === 0) {
      throw new AuthDataValidationError("username must be a non-empty string.");
    }
    try {
      const row = this.getCredentialStatement.get(username);
      if (!row) return null;
      return {
        username: row.username,
        passwordHash: row.password_hash,
        updatedAt: row.updated_at,
      };
    } catch (error) {
      throw new AuthDataAccessError("Failed to read auth credential.", error);
    }
  }

  savePasswordHash(username, passwordHash, updatedAt = new Date().toISOString()) {
    if (typeof username !== "string" || username.trim().length === 0) {
      throw new AuthDataValidationError("username must be a non-empty string.");
    }
    if (
      typeof passwordHash !== "string" ||
      !SCRYPT_HASH_REGEX.test(passwordHash)
    ) {
      throw new AuthDataValidationError("passwordHash must be a valid scrypt hash.");
    }
    try {
      this.upsertCredentialStatement.run({ username, passwordHash, updatedAt });
      return { username, passwordHash, updatedAt };
    } catch (error) {
      throw new AuthDataAccessError("Failed to save password hash.", error);
    }
  }

  createResetToken({
    tokenHash,
    username,
    email,
    expiresAt,
    createdAt = new Date().toISOString(),
  }) {
    if (typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/i.test(tokenHash)) {
      throw new AuthDataValidationError("tokenHash must be a 64-character hex string.");
    }
    if (typeof username !== "string" || username.trim().length === 0) {
      throw new AuthDataValidationError("username must be a non-empty string.");
    }
    if (typeof email !== "string" || email.trim().length === 0) {
      throw new AuthDataValidationError("email must be a non-empty string.");
    }
    if (typeof expiresAt !== "string" || Number.isNaN(Date.parse(expiresAt))) {
      throw new AuthDataValidationError("expiresAt must be a valid ISO timestamp.");
    }
    try {
      this.insertResetTokenStatement.run({
        tokenHash,
        username,
        email: email.trim().toLowerCase(),
        expiresAt,
        createdAt,
      });
      return {
        tokenHash,
        username,
        email: email.trim().toLowerCase(),
        expiresAt,
        usedAt: null,
        createdAt,
      };
    } catch (error) {
      throw new AuthDataAccessError("Failed to create password reset token.", error);
    }
  }

  findResetToken(tokenHash) {
    if (typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/i.test(tokenHash)) {
      return null;
    }
    try {
      return mapTokenRow(this.findResetTokenStatement.get(tokenHash));
    } catch (error) {
      throw new AuthDataAccessError("Failed to find password reset token.", error);
    }
  }

  invalidateUserTokens(username, usedAt = new Date().toISOString()) {
    if (typeof username !== "string" || username.trim().length === 0) {
      return 0;
    }
    try {
      const result = this.invalidateUserTokensStatement.run({ username, usedAt });
      return result.changes;
    } catch (error) {
      throw new AuthDataAccessError("Failed to invalidate reset tokens.", error);
    }
  }

  deleteResetToken(tokenHash) {
    if (typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/i.test(tokenHash)) {
      return false;
    }
    try {
      const result = this.deleteTokenStatement.run(tokenHash);
      return result.changes > 0;
    } catch (error) {
      throw new AuthDataAccessError("Failed to delete password reset token.", error);
    }
  }

  consumeResetTokenAndSavePassword({
    tokenHash,
    passwordHash,
    nowIso = new Date().toISOString(),
  }) {
    if (typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/i.test(tokenHash)) {
      return { consumed: false, reason: "INVALID_TOKEN" };
    }
    if (
      typeof passwordHash !== "string" ||
      !SCRYPT_HASH_REGEX.test(passwordHash)
    ) {
      throw new AuthDataValidationError("passwordHash must be a valid scrypt hash.");
    }

    const txn = this.database.transaction(() => {
      const row = this.findResetTokenStatement.get(tokenHash);
      if (!row) {
        return { consumed: false, reason: "INVALID_TOKEN" };
      }
      if (row.used_at) {
        return { consumed: false, reason: "TOKEN_USED" };
      }
      if (Date.parse(row.expires_at) <= Date.parse(nowIso)) {
        return { consumed: false, reason: "TOKEN_EXPIRED" };
      }

      const updateResult = this.markTokenUsedStatement.run({
        tokenHash,
        usedAt: nowIso,
      });
      if (updateResult.changes !== 1) {
        return { consumed: false, reason: "TOKEN_USED" };
      }

      this.upsertCredentialStatement.run({
        username: row.username,
        passwordHash,
        updatedAt: nowIso,
      });

      this.invalidateUserTokensStatement.run({
        username: row.username,
        usedAt: nowIso,
      });

      return {
        consumed: true,
        username: row.username,
        email: row.email,
      };
    });

    try {
      return txn();
    } catch (error) {
      throw new AuthDataAccessError("Failed to consume reset token.", error);
    }
  }

  pruneExpiredTokens(nowIso = new Date().toISOString()) {
    try {
      const result = this.pruneExpiredTokensStatement.run(nowIso);
      return result.changes;
    } catch (error) {
      throw new AuthDataAccessError("Failed to prune expired reset tokens.", error);
    }
  }
}

module.exports = {
  AuthDataAccessError,
  AuthDataValidationError,
  AuthRepository,
};
