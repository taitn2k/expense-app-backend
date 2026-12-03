// Phạm vi dữ liệu người dùng được xem: giao dịch/ví của chính họ và của ví được chia sẻ cho họ.
const TRANSACTION_SCOPE = '(t.user_id = $1 OR t.wallet_id IN (SELECT wallet_id FROM wallet_members WHERE user_id = $1))';
const WALLET_SCOPE = '(w.user_id = $1 OR w.wallet_id IN (SELECT wallet_id FROM wallet_members WHERE user_id = $1))';

module.exports = { TRANSACTION_SCOPE, WALLET_SCOPE };
