import bcrypt from 'bcryptjs';
import pool from '../config/db.js';

const usernames = ['sysadmin1', 'syadmin2'];
let connection;

try {
    const password = process.env.SPORTS_ADMIN_TEMP_PASSWORD;
    if (!password || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
        throw new Error('Set SPORTS_ADMIN_TEMP_PASSWORD to a password of at least 8 characters and at most 72 UTF-8 bytes.');
    }

    connection = await pool.getConnection();
    await connection.beginTransaction();
    for (const username of usernames) {
        const [[existing]] = await connection.execute(
            'SELECT role, admin_scope, is_active FROM users WHERE username = ? FOR UPDATE',
            [username]
        );
        if (existing) {
            if (existing.role !== 'Admin' || (existing.admin_scope && existing.admin_scope !== 'Full') || !existing.is_active) {
                throw new Error(`Account ${username} exists without active full admin access.`);
            }
            continue;
        }
        const hash = await bcrypt.hash(password, 12);
        await connection.execute(
            `INSERT INTO users (username, email, password_hash, role, admin_scope, is_active, must_change_password)
             VALUES (?, ?, ?, 'Admin', 'Full', 1, 1)`,
            [username, `${username}@sports-admin.invalid`, hash]
        );
    }
    await connection.commit();
    console.log(`Sports admin accounts are ready: ${usernames.join(', ')}.`);
} catch (error) {
    await connection?.rollback();
    console.error(error.message);
    process.exitCode = 1;
} finally {
    connection?.release();
    await pool.end();
}
