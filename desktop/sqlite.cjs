// The installed Electron runtime includes SQLite. Keep desktop builds independent
// of a second Node installation and of better-sqlite3's platform-specific ABI.
const { DatabaseSync } = require('node:sqlite')

module.exports = class DesktopDatabase extends DatabaseSync {
  #depth = 0
  pragma(sql) {
    return this.prepare('PRAGMA ' + sql).all()
  }

  prepare(sql) {
    const statement = super.prepare(sql)
    statement.setAllowUnknownNamedParameters(true)
    statement.pluck = () => ({
      all: (...args) => statement.all(...args).map(row => Object.values(row)[0]),
      get: (...args) => Object.values(statement.get(...args) ?? {})[0],
    })
    // Backup rows follow the explicit SELECT column order.
    statement.raw = () => {
      if (statement.setReturnArrays) {
        statement.setReturnArrays(true)
        return statement
      }
      // Older Node 22 test runners don't have setReturnArrays.
      return { all: () => statement.all().map(Object.values) }
    }
    return statement
  }

  transaction(callback) {
    const run = mode => (...args) => {
      const nested = this.#depth > 0
      this.exec(nested ? 'SAVEPOINT heartbeat_nested' : 'BEGIN ' + mode)
      this.#depth++
      try {
        const value = callback(...args)
        this.exec(nested ? 'RELEASE heartbeat_nested' : 'COMMIT')
        return value
      } catch (error) {
        if (this.isTransaction !== false) {
          this.exec(nested ? 'ROLLBACK TO heartbeat_nested; RELEASE heartbeat_nested' : 'ROLLBACK')
        }
        // node:sqlite exposes extended SQLite result codes numerically.
        if (error.code === 'ERR_SQLITE_ERROR' && (error.errcode & 255) === 19) {
          error.code = 'SQLITE_CONSTRAINT'
        }
        throw error
      } finally {
        this.#depth--
      }
    }
    return Object.assign(run('DEFERRED'), { immediate: run('IMMEDIATE') })
  }
}
