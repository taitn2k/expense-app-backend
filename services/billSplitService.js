const pool = require('../db');
const config = require('../config');
const { badRequest } = require('../utils/errors');
const { parseId, parseOptionalId } = require('../utils/ids');
const { todayInVietnam } = require('../utils/dates');
const splitMath = require('./billSplitMath');
const transactionService = require('./transactionService');
const walletService = require('./walletService');

async function existingSplit(userId, clientRef, client) {
    const { rows } = await client.query(
        'SELECT * FROM bill_splits WHERE user_id = $1 AND client_ref = $2',
        [userId, clientRef]
    );
    if (rows.length === 0) return null;
    const split = rows[0];
    const debts = await client.query('SELECT debt_id, counterparty, principal FROM debts WHERE bill_split_id = $1 ORDER BY debt_id', [split.bill_split_id]);
    let expense = null;
    if (split.transaction_id) {
        const tx = await client.query('SELECT * FROM transactions WHERE transaction_id = $1', [split.transaction_id]);
        if (tx.rows.length > 0) expense = transactionService.mapTransaction(tx.rows[0]);
    }
    return {
        bill_split_id: split.bill_split_id,
        bill_name: split.bill_name,
        mode: split.mode,
        payer: split.details && split.details.payer || 'Tôi',
        total_amount: Number(split.total_amount),
        my_share: Number(split.my_share),
        personal_expense: expense,
        loans: debts.rows.map((row) => ({ ...row, principal: Number(row.principal) })),
        duplicated: true
    };
}

async function create(userId, data = {}) {
    const split = splitMath.calculate(data);
    const clientRef = String(data.client_ref || '').trim();
    if (!clientRef || clientRef.length > 64) throw badRequest('client_ref là bắt buộc và tối đa 64 ký tự');
    const categoryId = parseId(data.category_id);
    if (!categoryId) throw badRequest('Chọn danh mục chi tiêu');
    let walletId = parseOptionalId(data.wallet_id);
    if (!walletId) walletId = await walletService.ensureDefaultWallet(userId, data.currency || config.defaultCurrency);
    const wallet = await walletService.assertWalletAccess(userId, walletId);
    if (Number(wallet.user_id) !== Number(userId) || wallet.is_shared) {
        throw badRequest('Chia hóa đơn cần dùng ví cá nhân do bạn sở hữu');
    }

    const client = await pool.connect();
    let expense = null;
    let warnings = [];
    let balance = null;
    let committed = false;
    try {
        await client.query('BEGIN');
        const duplicate = await existingSplit(userId, clientRef, client);
        if (duplicate) {
            await client.query('COMMIT');
            return duplicate;
        }

        const date = data.transaction_date || todayInVietnam();
        const inserted = await client.query(
            `INSERT INTO bill_splits (user_id, wallet_id, bill_name, total_amount, my_share, mode, details, client_ref)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
             ON CONFLICT (user_id, client_ref) DO NOTHING RETURNING bill_split_id`,
            [userId, walletId, split.bill_name, split.total_amount, split.my_share, split.mode,
                JSON.stringify({ payer: split.payer, participants: split.participants, items: split.items }), clientRef]
        );
        if (inserted.rows.length === 0) {
            const concurrent = await existingSplit(userId, clientRef, client);
            await client.query('COMMIT');
            return concurrent;
        }
        const billSplitId = inserted.rows[0].bill_split_id;

        if (split.my_share > 0) {
            const result = await transactionService.create(userId, {
                category_id: categoryId,
                amount: split.my_share,
                type: 'EXPENSE',
                note: `Chia hóa đơn: ${split.bill_name}`,
                transaction_date: date,
                wallet_id: walletId,
                currency: wallet.currency,
                client_ref: `bill-${clientRef}`.slice(0, 64)
            }, { client, skipWarnings: true });
            if (result.pending_approval) throw badRequest('Không thể chờ duyệt phần chi cá nhân khi chia hóa đơn');
            expense = result.transaction;
            balance = result.balance;
            await client.query('UPDATE bill_splits SET transaction_id = $1 WHERE bill_split_id = $2', [expense.transaction_id, billSplitId]);
            if (split.payer !== 'Tôi') {
                await walletService.applyWalletDelta(client, walletId, split.my_share);
                balance = await walletService.syncUserBalance(client, userId);
            }
        } else {
            const category = await client.query('SELECT category_id FROM categories WHERE category_id = $1 AND type = \'EXPENSE\'', [categoryId]);
            if (category.rows.length === 0) throw badRequest('Danh mục phải là danh mục chi tiêu');
        }

        const loans = [];
        const debtsToCreate = split.payer === 'Tôi'
            ? split.participants.map((person) => ({ person: person.name, amount: person.share, direction: 'LENT' }))
            : (split.my_share > 0 ? [{ person: split.payer, amount: split.my_share, direction: 'BORROWED' }] : []);
        for (const debtInfo of debtsToCreate) {
            const assignedItems = split.items.filter((item) => item.person === debtInfo.person).map((item) => item.label);
            const itemNote = assignedItems.length > 0 ? `: ${assignedItems.join(', ')}` : '';
            const note = split.payer === 'Tôi'
                ? `Chia hóa đơn "${split.bill_name}"${split.mode === 'ITEMS' ? ` (theo món${itemNote})` : ' (chia đều)'}`.slice(0, 255)
                : `Bạn đã thanh toán hóa đơn "${split.bill_name}"; tôi nợ phần của mình`.slice(0, 255);
            const debt = await client.query(
                `INSERT INTO debts (user_id, counterparty, direction, principal, interest_rate, interest_type,
                                    term_months, currency, start_date, note, bill_split_id)
                 VALUES ($1, $2, $8, $3, 0, 'SIMPLE', 0, $4, $5, $6, $7)
                 RETURNING debt_id, counterparty, principal`,
                [userId, debtInfo.person, debtInfo.amount, wallet.currency || config.defaultCurrency, date, note, billSplitId, debtInfo.direction]
            );
            loans.push({ ...debt.rows[0], principal: Number(debt.rows[0].principal) });
        }

        const friendTotal = split.payer === 'Tôi' ? Number((split.total_amount - split.my_share).toFixed(2)) : 0;
        if (friendTotal > 0) {
            await walletService.applyWalletDelta(client, walletId, -friendTotal);
            balance = await walletService.syncUserBalance(client, userId);
        }
        await client.query('COMMIT');
        committed = true;

        if (split.my_share > 0) {
            const budgetService = require('./budgetService');
            warnings = await budgetService.warningsForTransaction(userId, {
                categoryId, walletId, date
            });
        }
        return {
            bill_split_id: billSplitId,
            bill_name: split.bill_name,
            mode: split.mode,
            payer: split.payer,
            total_amount: split.total_amount,
            my_share: split.my_share,
            personal_expense: expense,
            loans,
            balance,
            warnings,
            duplicated: false
        };
    } catch (error) {
        if (!committed) await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

module.exports = { create };
