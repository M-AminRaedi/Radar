export function tryAcquireLock(db, name, owner, ttlMs) {
  const nowIso = new Date().toISOString();
  const expires = new Date(Date.now() + ttlMs).toISOString();
  try {
    db.exec("BEGIN IMMEDIATE");
  } catch (error) {
    if (isBusy(error)) return false;
    throw error;
  }
  try {
    db.prepare("DELETE FROM job_locks WHERE name = ? AND expires_at <= ?").run(name, nowIso);
    const row = db.prepare("SELECT owner FROM job_locks WHERE name = ?").get(name);
    if (row && row.owner !== owner) {
      db.exec("COMMIT");
      return false;
    }
    if (row) {
      db.prepare("UPDATE job_locks SET expires_at = ?, acquired_at = ? WHERE name = ?").run(expires, nowIso, name);
    } else {
      db.prepare("INSERT INTO job_locks (name, owner, expires_at, acquired_at) VALUES (?, ?, ?, ?)")
        .run(name, owner, expires, nowIso);
    }
    db.exec("COMMIT");
    return true;
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch { /* already finished */ }
    if (isBusy(error)) return false;
    throw error;
  }
}

export function releaseLock(db, name, owner) {
  db.prepare("DELETE FROM job_locks WHERE name = ? AND owner = ?").run(name, owner);
}

function isBusy(error) {
  const text = `${error?.code || ""} ${error?.message || ""}`;
  return text.includes("SQLITE_BUSY") || text.includes("database is locked");
}
