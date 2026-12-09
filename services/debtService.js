const pool = require('../db');
const config = require('../config');
const debtMath = require('./debtMath');
const payoffMath = require('./payoffMath');
const { badRequest, notFound, conflict } = require('../utils/errors');
const { parseId, parseOptionalId } = require('../utils/ids');
const { todayInVietnam, parseDateOnly } = require('../utils/dates');
const { parsePagination } = require('../utils/query');

const DIRECTIONS = ['LENT', 'BORROWED'];
const INTEREST_TYPES = ['SIMPLE', 'COMPOUND'];

let walletService = null;
function wallets() {
    if (!walletService) walletService = require('./walletService');
    return walletService;
}

function mapDebt(row, payments = []) {
    const base = {
        debt_id: row.debt_id,
        user_id: row.user_id,
        counterparty: row.counterparty,
        direction: row.direction,
        principal: Number(row.principal),
        interest_rate: Number(row.interest_rate),
        interest_type: row.interest_type,
        term_months: Number(row.term_months),
        currency: row.currency,
        start_date: parseDateOnly(row.start_date),
        due_date: row.due_date ? parseDateOnly(row.due_date) : null,
        status: row.status,
        note: row.note,
        created_at: row.created_at
    };
    const summary = debtMath.summarizeDebt({
        principal: base.principal,
        annualRate: base.interest_rate,
        termMonths: base.term_months,
        interestType: base.interest_type,
        startDate: base.start_date,
        payments
    });
    const status = summary.remaining_amount <= 0.005 ? 'CLOSED' : 'OPEN';

    return {
        ...base,
        status,
        paid_amount: summary.paid_amount,
        paid_principal: summary.paid_principal,
        paid_interest: summary.paid_interest,
        outstanding_principal: summary.outstanding_principal,
        total_interest: summary.total_interest,
        total_payable: summary.total_payable,
        remaining_amount: summary.remaining_amount,
        installment_count: summary.installment_count,
        paid_installments: summary.paid_installments,
        next_due_date: summary.next_due_date,
        next_payment: summary.next_payment,
        progress_percent: summary.progress_percent,
        payment_count: payments.length,
        overdue: base.due_date ? base.due_date < todayInVietnam() && status === 'OPEN' : false
    };
}

async function paymentsOf(debtIds, client = null) {
    if (debtIds.length === 0) return new Map();
    const db = client || pool;
    const { rows } = await db.query(
        `SELECT * FROM debt_payments WHERE debt_id = ANY($1::int[]) ORDER BY paid_at, payment_id`,
        [debtIds]
    );
    const map = new Map();
    rows.forEach((row) => {
        const list = map.get(row.debt_id) || [];
        list.push({ ...row, amount: Number(row.amount), principal_part: Number(row.principal_part), interest_part: Number(row.interest_part) });
        map.set(row.debt_id, list);
    });
    return map;
}

async function list(userId, query = {}) {
    const { page, limit, offset } = parsePagination(query);
    const params = [userId];
    let where = 'd.user_id = $1';
    if (query.direction) {
        params.push(String(query.direction).toUpperCase());
        where += ` AND d.direction = $${params.length}`;
    }
    if (query.q) {
        params.push(`%${String(query.q).trim()}%`);
        where += ` AND d.counterparty ILIKE $${params.length}`;
    }

    const { rows } = await pool.query(
        `SELECT d.* FROM debts d WHERE ${where}
         ORDER BY d.start_date DESC, d.debt_id DESC`,
        params
    );

    const payments = await paymentsOf(rows.map((row) => row.debt_id));
    const allDebts = rows.map((row) => mapDebt(row, payments.get(row.debt_id) || []));
    const filteredDebts = query.status
        ? allDebts.filter((debt) => debt.status === String(query.status).toUpperCase())
        : allDebts;
    const debts = filteredDebts.slice(offset, offset + limit);

    const totals = filteredDebts.reduce((acc, debt) => {
        const key = debt.direction === 'LENT' ? 'lent' : 'borrowed';
        acc[key].principal = Number((acc[key].principal + debt.principal).toFixed(2));
        acc[key].remaining = Number((acc[key].remaining + debt.remaining_amount).toFixed(2));
        return acc;
    }, { lent: { principal: 0, remaining: 0 }, borrowed: { principal: 0, remaining: 0 } });

    const total = filteredDebts.length;
    return {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
        debts,
        totals: {
            ...totals,
            net: Number((totals.lent.remaining - totals.borrowed.remaining).toFixed(2))
        }
    };
}

async function getById(userId, debtId, client = null) {
    const db = client || pool;
    const id = parseId(debtId);
    if (!id) throw badRequest('ID khoản nợ không hợp lệ');
    const { rows } = await db.query('SELECT * FROM debts WHERE debt_id = $1 AND user_id = $2', [id, userId]);
    if (rows.length === 0) throw notFound('Không tìm thấy khoản nợ');
    const payments = await paymentsOf([id], db);
    return mapDebt(rows[0], payments.get(id) || []);
}

function validatePayload(data) {
    if (!data.counterparty) throw badRequest('Thiếu tên người vay/cho vay');
    const direction = String(data.direction || '').toUpperCase();
    if (!DIRECTIONS.includes(direction)) throw badRequest('Chiều khoản nợ phải là LENT (cho vay) hoặc BORROWED (đi vay)');
    if (!(Number(data.principal) > 0)) throw badRequest('Số tiền gốc phải lớn hơn 0');
    if (!(Number(data.interest_rate || 0) >= 0)) throw badRequest('Lãi suất không được âm');
    const interestType = String(data.interest_type || 'SIMPLE').toUpperCase();
    if (!INTEREST_TYPES.includes(interestType)) throw badRequest('Cách tính lãi phải là SIMPLE hoặc COMPOUND');
    const termMonths = Number(data.term_months || 0);
    if (!(termMonths >= 0 && termMonths <= 600)) throw badRequest('Kỳ hạn (tháng) phải trong khoảng 0-600');
    return { direction, interestType, termMonths, principal: Number(data.principal), rate: Number(data.interest_rate || 0) };
}

async function create(userId, data) {
    const { direction, interestType, termMonths, principal, rate } = validatePayload(data);
    const { rows } = await pool.query(
        `INSERT INTO debts
           (user_id, counterparty, direction, principal, interest_rate, interest_type, term_months,
            currency, start_date, due_date, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
        [
            userId, String(data.counterparty).trim(), direction, principal, rate, interestType, termMonths,
            String(data.currency || config.defaultCurrency).toUpperCase(),
            data.start_date || todayInVietnam(),
            data.due_date || null,
            data.note || null
        ]
    );
    return { message: 'Đã lưu khoản nợ', debt: mapDebt(rows[0], []) };
}

async function update(userId, debtId, data) {
    const current = await getById(userId, debtId);
    const fields = [];
    const params = [];
    const push = (column, value) => {
        params.push(value);
        fields.push(`${column} = $${params.length}`);
    };

    if (data.counterparty !== undefined) push('counterparty', String(data.counterparty).trim());
    if (data.status !== undefined) {
        const status = String(data.status).toUpperCase();
        if (!['OPEN', 'CLOSED'].includes(status)) throw badRequest('Trạng thái khoản nợ phải là OPEN hoặc CLOSED');
        if (status === 'CLOSED' && current.remaining_amount > 0.005) {
            throw conflict('Chỉ có thể chuyển khoản nợ sang lịch sử sau khi thanh toán đủ');
        }
        if (status === 'OPEN' && current.remaining_amount <= 0.005) {
            throw conflict('Khoản nợ đã tất toán không thể mở lại');
        }
        push('status', status);
    }
    if (data.principal !== undefined) {
        if (!(Number(data.principal) > 0)) throw badRequest('Số tiền gốc phải lớn hơn 0');
        push('principal', Number(data.principal));
    }
    if (data.interest_rate !== undefined) push('interest_rate', Number(data.interest_rate));
    if (data.interest_type !== undefined) push('interest_type', String(data.interest_type).toUpperCase());
    if (data.term_months !== undefined) push('term_months', Number(data.term_months));
    if (data.due_date !== undefined) push('due_date', data.due_date);
    if (data.note !== undefined) push('note', data.note);
    if (data.currency !== undefined) push('currency', String(data.currency).toUpperCase());

    if (fields.length === 0) throw badRequest('Không có thông tin nào để cập nhật');

    params.push(current.debt_id, userId);
    const { rows } = await pool.query(
        `UPDATE debts SET ${fields.join(', ')}, updated_at = NOW()
         WHERE debt_id = $${params.length - 1} AND user_id = $${params.length} RETURNING *`,
        params
    );
    const payments = await paymentsOf([current.debt_id]);
    return { message: 'Đã cập nhật khoản nợ', debt: mapDebt(rows[0], payments.get(current.debt_id) || []) };
}

async function remove(userId, debtId) {
    const current = await getById(userId, debtId);
    await pool.query('DELETE FROM debts WHERE debt_id = $1 AND user_id = $2', [current.debt_id, userId]);
    return { message: 'Đã xóa khoản nợ và các lần thanh toán' };
}

/** Lịch trả nợ theo kỳ (kèm trạng thái đã trả hay chưa). */
async function schedule(userId, debtId) {
    const debt = await getById(userId, debtId);
    const summary = debtMath.summarizeDebt({
        principal: debt.principal,
        annualRate: debt.interest_rate,
        termMonths: debt.term_months,
        interestType: debt.interest_type,
        startDate: debt.start_date,
        payments: []
    });
    const { rows } = await pool.query(
        'SELECT payment_id, amount, principal_part, interest_part, paid_at FROM debt_payments WHERE debt_id = $1 ORDER BY paid_at, payment_id',
        [debt.debt_id]
    );

    let paidRemaining = rows.length;
    const installments = summary.schedule.map((item) => {
        const paid = paidRemaining > 0;
        if (paid) paidRemaining -= 1;
        return { ...item, paid, status: paid ? 'PAID' : (item.due_date < todayInVietnam() ? 'OVERDUE' : 'PENDING') };
    });

    return {
        debt,
        installments,
        summary: {
            installment_count: summary.installment_count,
            total_interest: summary.total_interest,
            total_payable: summary.total_payable,
            monthly_payment: summary.schedule.length > 0 ? summary.schedule[0].payment : 0
        },
        payments: rows.map((row) => ({
            ...row,
            amount: Number(row.amount),
            principal_part: Number(row.principal_part),
            interest_part: Number(row.interest_part)
        }))
    };
}

/** Ghi nhận một lần trả nợ: tách lãi trước, gốc sau; tuỳ chọn trừ vào ví. */
async function addPayment(userId, debtId, data) {
    const debt = await getById(userId, debtId);
    if (debt.remaining_amount <= 0.005) throw conflict('Khoản nợ đã tất toán');

    const amount = Number(data.amount);
    if (!(amount > 0)) throw badRequest('Số tiền trả phải lớn hơn 0');
    if (amount - debt.remaining_amount > 0.005) {
        throw badRequest(`Số tiền trả vượt quá số còn lại ${debt.remaining_amount}`);
    }

    const walletId = parseOptionalId(data.wallet_id);
    if (walletId) await wallets().assertWalletAccess(userId, walletId);

    // Có kỳ hạn: phân bổ theo lịch trả nợ (đúng lãi/gốc của từng kỳ).
    // Không kỳ hạn: trả lãi trước, còn lại vào gốc.
    const split = debt.term_months > 0
        ? debtMath.allocatePayment({
            schedule: debtMath.buildSchedule({
                principal: debt.principal,
                annualRate: debt.interest_rate,
                termMonths: debt.term_months,
                interestType: debt.interest_type,
                startDate: debt.start_date
            }),
            paidAmount: debt.paid_amount,
            amount
        })
        : debtMath.splitPayment({
            outstandingPrincipal: debt.outstanding_principal,
            outstandingInterest: Math.max(0, Number((debt.total_interest - debt.paid_interest).toFixed(2))),
            amount
        });

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const paidAt = data.paid_at || todayInVietnam();
        await client.query(
            `INSERT INTO debt_payments (debt_id, amount, principal_part, interest_part, wallet_id, paid_at, note)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [debt.debt_id, amount, split.principal_part, split.interest_part, walletId, paidAt, data.note || null]
        );

        if (walletId) {
            // Cho vay (LENT): thu tiền về ví -> cộng; Đi vay (BORROWED): trả tiền -> trừ
            const delta = debt.direction === 'LENT' ? amount : -amount;
            await wallets().applyWalletDelta(client, walletId, delta);
            await wallets().syncUserBalance(client, userId);
        }

        const updatedSummary = await client.query(
            'SELECT COALESCE(SUM(amount), 0) AS paid_amount FROM debt_payments WHERE debt_id = $1',
            [debt.debt_id]
        );
        const settled = Number(updatedSummary.rows[0].paid_amount) >= debt.total_payable - 0.005;
        await client.query('UPDATE debts SET status = $1, updated_at = NOW() WHERE debt_id = $2',
            [settled ? 'CLOSED' : 'OPEN', debt.debt_id]);

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }

    const updated = await getById(userId, debt.debt_id);
    return {
        message: 'Đã ghi nhận thanh toán',
        debt: updated,
        split: { interest_part: split.interest_part, principal_part: split.principal_part }
    };
}

/**
 * Kế hoạch trả nợ cho các khoản ĐI VAY đang mở: mô phỏng avalanche/snowball,
 * so sánh khi trả thêm mỗi tháng và so sánh hai chiến lược với nhau.
 */
async function payoffPlan(userId, query = {}) {
    const rawExtra = query.extra === undefined || query.extra === '' ? 0 : Number(query.extra);
    if (!(rawExtra >= 0)) throw badRequest('Số tiền trả thêm mỗi tháng không được âm');

    const strategy = String(query.strategy || 'AVALANCHE').toUpperCase();
    if (!payoffMath.STRATEGIES.includes(strategy)) {
        throw badRequest(`Chiến lược trả nợ phải là: ${payoffMath.STRATEGIES.join(', ')}`);
    }

    const { rows } = await pool.query(
        "SELECT * FROM debts WHERE user_id = $1 AND direction = 'BORROWED' ORDER BY debt_id",
        [userId]
    );
    const payments = await paymentsOf(rows.map((row) => row.debt_id));

    const debts = rows
        .map((row) => mapDebt(row, payments.get(row.debt_id) || []))
        .filter((debt) => debt.status === 'OPEN')
        .map((debt) => ({
            debt_id: debt.debt_id,
            name: debt.counterparty,
            balance: debt.outstanding_principal,
            annual_rate: debt.interest_rate,
            // Không kỳ hạn: trả một lần đúng phần gốc còn lại; có kỳ hạn: trả kỳ kế tiếp
            monthly_payment: debt.term_months > 0 ? debt.next_payment : debt.outstanding_principal
        }));

    const plan = payoffMath.payoffPlan({ debts, extra: rawExtra, strategy });

    return {
        scope: 'BORROWED',
        strategy: plan.strategy,
        extra_monthly: plan.extra_monthly,
        monthly_minimum: plan.baseline.monthly_minimum,
        debt_count: debts.length,
        debts,
        plan: plan.plan,
        baseline: plan.baseline,
        saved_months: plan.saved_months,
        saved_interest: plan.saved_interest,
        comparison: payoffMath.compareStrategies({ debts, extra: rawExtra })
    };
}

module.exports = { list, create, update, remove, getById, addPayment, schedule, payoffPlan, mapDebt, DIRECTIONS, INTEREST_TYPES };
