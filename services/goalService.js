const pool = require('../db');
const config = require('../config');
const { badRequest, notFound, conflict } = require('../utils/errors');
const { parseId, parseOptionalId } = require('../utils/ids');
const { todayInVietnam, parseDateOnly, diffDays } = require('../utils/dates');
const { parsePagination } = require('../utils/query');

let walletService = null;
function wallets() {
    if (!walletService) walletService = require('./walletService');
    return walletService;
}

function mapGoal(row, contributions = []) {
    const target = Number(row.target_amount);
    const saved = contributions.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const targetDate = row.target_date ? parseDateOnly(row.target_date) : null;
    const daysLeft = targetDate ? diffDays(todayInVietnam(), targetDate) : null;
    const remaining = Number(Math.max(0, target - saved).toFixed(2));
    const dailyNeeded = daysLeft && daysLeft > 0 ? Number((remaining / daysLeft).toFixed(2)) : null;

    return {
        goal_id: row.goal_id,
        user_id: row.user_id,
        wallet_id: row.wallet_id === null ? null : Number(row.wallet_id),
        wallet_name: row.wallet_name || null,
        wallet_balance: row.wallet_balance === undefined ? null : Number(row.wallet_balance),
        name: row.name,
        target_amount: target,
        saved_amount: Number(saved.toFixed(2)),
        remaining_amount: remaining,
        currency: row.currency,
        target_date: targetDate,
        days_left: daysLeft,
        daily_needed: dailyNeeded,
        progress_percent: target > 0 ? Number(((Math.min(saved, target) / target) * 100).toFixed(2)) : 0,
        status: row.status,
        contribution_count: contributions.length,
        is_reached: saved >= target,
        note: row.note,
        created_at: row.created_at
    };
}

async function contributionsOf(goalIds, client = null) {
    if (goalIds.length === 0) return new Map();
    const db = client || pool;
    const { rows } = await db.query(
        `SELECT g.*, t.type AS transaction_type FROM goal_contributions g
         LEFT JOIN transactions t ON t.transaction_id = g.transaction_id
         WHERE g.goal_id = ANY($1::int[]) ORDER BY g.contributed_at, g.contribution_id`,
        [goalIds]
    );
    const map = new Map();
    rows.forEach((row) => {
        const list = map.get(row.goal_id) || [];
        list.push({ ...row, amount: Number(row.amount) });
        map.set(row.goal_id, list);
    });
    return map;
}

async function list(userId, query = {}) {
    const { page, limit, offset } = parsePagination(query);
    const params = [userId];
    let where = 'g.user_id = $1';
    if (query.status) {
        params.push(String(query.status).toUpperCase());
        where += ` AND g.status = $${params.length}`;
    }

    const { rows } = await pool.query(
        `SELECT g.*, w.name AS wallet_name, w.balance AS wallet_balance
         FROM savings_goals g
         LEFT JOIN wallets w ON w.wallet_id = g.wallet_id
         WHERE ${where}
         ORDER BY g.status, g.target_date NULLS LAST
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
    );
    const { rows: countRows } = await pool.query(`SELECT COUNT(*)::int AS total FROM savings_goals g WHERE ${where}`, params);

    const contributions = await contributionsOf(rows.map((row) => row.goal_id));
    const goals = rows.map((row) => mapGoal(row, contributions.get(row.goal_id) || []));
    const total = countRows[0].total;

    return {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
        goals,
        summary: {
            target_total: Number(goals.reduce((sum, goal) => sum + goal.target_amount, 0).toFixed(2)),
            saved_total: Number(goals.reduce((sum, goal) => sum + goal.saved_amount, 0).toFixed(2))
        }
    };
}

async function getById(userId, goalId, client = null) {
    const db = client || pool;
    const id = parseId(goalId);
    if (!id) throw badRequest('ID mục tiêu không hợp lệ');
    const { rows } = await db.query(
        `SELECT g.*, w.name AS wallet_name, w.balance AS wallet_balance
         FROM savings_goals g LEFT JOIN wallets w ON w.wallet_id = g.wallet_id
         WHERE g.goal_id = $1 AND g.user_id = $2`,
        [id, userId]
    );
    if (rows.length === 0) throw notFound('Không tìm thấy mục tiêu tiết kiệm');
    const contributions = await contributionsOf([id], db);
    return mapGoal(rows[0], contributions.get(id) || []);
}

async function create(userId, data) {
    if (!data.name) throw badRequest('Tên mục tiêu là bắt buộc');
    if (!(Number(data.target_amount) > 0)) throw badRequest('Số tiền mục tiêu phải lớn hơn 0');

    const walletId = parseOptionalId(data.wallet_id);
    if (walletId) await wallets().assertWalletAccess(userId, walletId);

    const { rows } = await pool.query(
        `INSERT INTO savings_goals (user_id, wallet_id, name, target_amount, currency, target_date, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [
            userId, walletId, String(data.name).trim(), Number(data.target_amount),
            String(data.currency || config.defaultCurrency).toUpperCase(),
            data.target_date || null, data.note || null
        ]
    );
    return { message: 'Đã tạo mục tiêu tiết kiệm', goal: mapGoal(rows[0], []) };
}

async function update(userId, goalId, data) {
    const current = await getById(userId, goalId);
    const fields = [];
    const params = [];
    const push = (column, value) => {
        params.push(value);
        fields.push(`${column} = $${params.length}`);
    };

    if (data.name !== undefined) push('name', String(data.name).trim());
    if (data.target_amount !== undefined) {
        if (!(Number(data.target_amount) > 0)) throw badRequest('Số tiền mục tiêu phải lớn hơn 0');
        push('target_amount', Number(data.target_amount));
    }
    if (data.wallet_id !== undefined) {
        const walletId = parseOptionalId(data.wallet_id);
        if (walletId) await wallets().assertWalletAccess(userId, walletId);
        push('wallet_id', walletId);
    }
    if (data.target_date !== undefined) push('target_date', data.target_date);
    if (data.status !== undefined) {
        const status = String(data.status).toUpperCase();
        if (!['ACTIVE', 'DONE', 'CANCELLED'].includes(status)) throw badRequest('Trạng thái phải là ACTIVE, DONE hoặc CANCELLED');
        push('status', status);
    }
    if (data.note !== undefined) push('note', data.note);
    if (data.currency !== undefined) push('currency', String(data.currency).toUpperCase());

    if (fields.length === 0) throw badRequest('Không có thông tin nào để cập nhật');

    params.push(current.goal_id, userId);
    const { rows } = await pool.query(
        `UPDATE savings_goals SET ${fields.join(', ')}, updated_at = NOW()
         WHERE goal_id = $${params.length - 1} AND user_id = $${params.length} RETURNING *`,
        params
    );
    const contributions = await contributionsOf([current.goal_id]);
    return { message: 'Đã cập nhật mục tiêu', goal: mapGoal(rows[0], contributions.get(current.goal_id) || []) };
}

async function remove(userId, goalId) {
    const current = await getById(userId, goalId);
    await pool.query('DELETE FROM savings_goals WHERE goal_id = $1 AND user_id = $2', [current.goal_id, userId]);
    return { message: 'Đã xóa mục tiêu tiết kiệm' };
}

/**
 * Nạp tiền vào mục tiêu. Nếu mục tiêu gắn ví và có ví nguồn, tiền được chuyển
 * bằng bút toán kép giữa hai ví (ví nguồn -> ví mục tiêu).
 */
async function contribute(userId, goalId, data) {
    const goal = await getById(userId, goalId);
    const amount = Number(data.amount);
    if (!(amount > 0)) throw badRequest('Số tiền nạp phải lớn hơn 0');
    if (goal.status === 'CANCELLED') throw conflict('Mục tiêu đã bị huỷ');

    const fromWalletId = parseOptionalId(data.from_wallet_id);
    let transfer = null;

    if (fromWalletId && goal.wallet_id) {
        transfer = await wallets().transfer(userId, {
            from_wallet_id: fromWalletId,
            to_wallet_id: goal.wallet_id,
            amount,
            note: `Nạp mục tiêu: ${goal.name}`,
            transfer_date: data.contributed_at || todayInVietnam(),
            client_ref: data.client_ref || null
        });
    } else if (fromWalletId) {
        // Mục tiêu không gắn ví: chỉ ghi nhận khoản nạp
        await wallets().assertWalletAccess(userId, fromWalletId);
    }

    const { rows } = await pool.query(
        `INSERT INTO goal_contributions (goal_id, amount, wallet_id, contributed_at, note)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [goal.goal_id, amount, goal.wallet_id || fromWalletId || null, data.contributed_at || todayInVietnam(), data.note || null]
    );

    const updated = await getById(userId, goal.goal_id);
    return {
        message: transfer ? 'Đã nạp tiền vào mục tiêu bằng chuyển khoản ví' : 'Đã ghi nhận khoản nạp vào mục tiêu',
        contribution: { ...rows[0], amount: Number(rows[0].amount) },
        goal: updated,
        transfer: transfer ? transfer.transfer : null
    };
}

module.exports = { list, create, update, remove, getById, contribute, mapGoal };
