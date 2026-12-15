const localDatabaseHosts = new Set([
    '0.0.0.0',
    '127.0.0.1',
    '::1',
    '[::1]',
    'localhost',
])

export const remoteSeedOverrideVariable = 'PAGEQUEST_ALLOW_REMOTE_SEED'

/**
 * The seed script deletes every table, so it only runs against a local database unless the
 * override variable is set to 1.
 *
 * @param {string} connectionString
 * @param {Record<string, string | undefined>} env
 */
export function assertLocalSeedTarget(connectionString, env) {
    if (env[remoteSeedOverrideVariable] === '1') {
        return
    }

    const host = getDatabaseHost(connectionString)

    if (host && localDatabaseHosts.has(host)) {
        return
    }

    throw new Error(
        `Refusing to seed ${host ?? 'an unrecognized database'}: seeding deletes all data and only runs against a local ` +
            `database. Unset DATABASE_URL, or set ${remoteSeedOverrideVariable}=1 if you really mean to wipe that database.`
    )
}

/** @param {string} connectionString */
function getDatabaseHost(connectionString) {
    try {
        return new URL(connectionString).hostname || null
    } catch {
        return null
    }
}
