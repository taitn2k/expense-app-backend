/** Ghi nhật ký thao tác trong cùng giao dịch DB với thay đổi nghiệp vụ. */
async function record(client, { walletId, actorUserId, transactionId = null, action, details = {} }) {
    if (!walletId) return;
    await client.query(
        `INSERT INTO wallet_activity (wallet_id, actor_user_id, transaction_id, action, details)
         VALUES ($1, $2, $3, $4, $5::jsonb)`,
        [walletId, actorUserId, transactionId, action, JSON.stringify(details)]
    );
}

module.exports = { record };
