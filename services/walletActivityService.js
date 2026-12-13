const pool = require('../db');
const walletService = require('./walletService');
const transactionService = require('./transactionService');
const activityLog = require('./activityLog');
const { badRequest, notFound } = require('../utils/errors');
const { parseId } = require('../utils/ids');

async function list(userId, walletId) {
    const wallet = await walletService.assertWalletAccess(userId, walletId);
    const { rows } = await pool.query(
        `SELECT a.activity_id, a.action, a.details, a.created_at,
                a.transaction_id, u.full_name AS actor_name, t.amount, t.type, t.note,
                c.name AS category_name
         FROM wallet_activity a
         JOIN users u ON u.user_id = a.actor_user_id
         LEFT JOIN transactions t ON t.transaction_id = a.transaction_id
         LEFT JOIN categories c ON c.category_id = t.category_id
         WHERE a.wallet_id = $1
         ORDER BY a.created_at DESC, a.activity_id DESC
         LIMIT 100`,
        [wallet.wallet_id]
    );
    return { wallet_id: wallet.wallet_id, wallet_name: wallet.name, activity: rows };
}

async function setApprovalThreshold(userId, walletId, rawThreshold) {
    const wallet = await walletService.assertWalletAccess(userId, walletId, { ownerOnly: true });
    const threshold = Number(rawThreshold);
    if (!Number.isFinite(threshold) || threshold < 0) throw badRequest('Ngưỡng duyệt phải là số không âm');
    const { rows } = await pool.query(
        `UPDATE wallets SET approval_threshold = $1, updated_at = NOW()
         WHERE wallet_id = $2 RETURNING wallet_id, approval_threshold`,
        [threshold, wallet.wallet_id]
    );
    return { wallet_id: wallet.wallet_id, approval_threshold: Number(rows[0].approval_threshold) };
}

async function listPendingApprovals(userId, walletId) {
    const wallet = await walletService.assertWalletAccess(userId, walletId, { ownerOnly: true });
    const { rows } = await pool.query(
        `SELECT r.approval_id, r.amount, r.note, r.transaction_date, r.currency, r.created_at,
                r.requested_by, u.full_name AS requester_name, c.name AS category_name
         FROM expense_approval_requests r
         JOIN users u ON u.user_id = r.requested_by
         JOIN categories c ON c.category_id = r.category_id
         WHERE r.wallet_id = $1 AND r.status = 'PENDING'
         ORDER BY r.created_at, r.approval_id`,
        [wallet.wallet_id]
    );
    return { wallet_id: wallet.wallet_id, approvals: rows };
}

/**
 * Khoản chi đã bị chủ ví từ chối: thành viên thấy yêu cầu của chính mình, chủ ví thấy tất cả.
 * Khoản chi bị từ chối không sinh giao dịch nên đây là chỗ duy nhất thành viên biết mình bị từ chối.
 */
async function listRejectedApprovals(userId, walletId) {
    const wallet = await walletService.assertWalletAccess(userId, walletId);
    const isOwner = Number(wallet.user_id) === Number(userId);
    const { rows } = await pool.query(
        `SELECT r.approval_id, r.amount, r.note, r.transaction_date, r.currency, r.created_at,
                r.reviewed_at, r.requested_by, u.full_name AS requester_name,
                c.name AS category_name, v.full_name AS reviewer_name
         FROM expense_approval_requests r
         JOIN users u ON u.user_id = r.requested_by
         JOIN categories c ON c.category_id = r.category_id
         LEFT JOIN users v ON v.user_id = r.reviewed_by
         WHERE r.wallet_id = $1 AND r.status = 'REJECTED' AND ($2::boolean OR r.requested_by = $3)
         ORDER BY r.reviewed_at DESC NULLS LAST, r.approval_id DESC
         LIMIT 100`,
        [wallet.wallet_id, isOwner, userId]
    );
    return { wallet_id: wallet.wallet_id, wallet_name: wallet.name, approvals: rows };
}

async function review(userId, approvalId, decision) {
    const id = parseId(approvalId);
    if (!id) throw badRequest('ID yêu cầu duyệt không hợp lệ');
    if (!['APPROVE', 'REJECT'].includes(String(decision).toUpperCase())) {
        throw badRequest('Quyết định chỉ nhận APPROVE hoặc REJECT');
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const { rows } = await client.query(
            `SELECT r.*, w.user_id AS wallet_owner_id
             FROM expense_approval_requests r JOIN wallets w ON w.wallet_id = r.wallet_id
             WHERE r.approval_id = $1 FOR UPDATE OF r`,
            [id]
        );
        if (rows.length === 0) throw notFound('Không tìm thấy yêu cầu duyệt');
        const request = rows[0];
        await walletService.assertWalletAccess(userId, request.wallet_id, { ownerOnly: true });
        if (request.status !== 'PENDING') throw badRequest('Yêu cầu này đã được xử lý');

        const approved = String(decision).toUpperCase() === 'APPROVE';
        let transaction = null;
        if (approved) {
            const result = await transactionService.create(request.requested_by, {
                category_id: request.category_id,
                amount: request.amount,
                type: 'EXPENSE',
                note: request.note,
                transaction_date: request.transaction_date,
                wallet_id: request.wallet_id,
                currency: request.currency,
                client_ref: request.client_ref
            }, { client, skipApproval: true });
            transaction = result.transaction;
        }

        const status = approved ? 'APPROVED' : 'REJECTED';
        await client.query(
            `UPDATE expense_approval_requests
             SET status = $1, reviewed_by = $2, reviewed_at = NOW(), transaction_id = $3
             WHERE approval_id = $4`,
            [status, userId, transaction ? transaction.transaction_id : null, id]
        );
        await activityLog.record(client, {
            walletId: request.wallet_id,
            actorUserId: userId,
            transactionId: transaction ? transaction.transaction_id : null,
            action: approved ? 'EXPENSE_APPROVED' : 'EXPENSE_REJECTED',
            details: { approval_id: id, amount: Number(request.amount), requester_id: request.requested_by }
        });
        await client.query('COMMIT');
        return { approval_id: id, status, transaction };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

module.exports = { list, setApprovalThreshold, listPendingApprovals, listRejectedApprovals, review };
