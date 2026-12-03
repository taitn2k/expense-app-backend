// Đối chiếu số dư ví: so số dư sổ sách với số dư thực tế - hàm thuần, không truy vấn DB.
// Lệch bao nhiêu thì sinh đúng một bút toán điều chỉnh (thu nếu thực tế nhiều hơn, chi nếu ít hơn).

const ADJUST_INCOME_CATEGORY = 'Điều chỉnh tăng';
const ADJUST_EXPENSE_CATEGORY = 'Điều chỉnh giảm';

function round(value) {
    return Number(Number(value || 0).toFixed(2));
}

function vnd(value) {
    return round(value).toLocaleString('vi-VN');
}

/**
 * @param {{book_balance?:number, actual_balance?:number}} input
 * @returns {{book_balance:number, actual_balance:number, difference:number, matched:boolean,
 *            direction:'INCREASE'|'DECREASE'|'MATCH', adjustment_type:'INCOME'|'EXPENSE'|null,
 *            adjustment_amount:number, message:string}}
 */
function reconcileDelta({ book_balance = 0, actual_balance = 0 } = {}) {
    const book = round(book_balance);
    const actual = round(actual_balance);
    const difference = round(actual - book);

    if (difference === 0) {
        return {
            book_balance: book,
            actual_balance: actual,
            difference: 0,
            matched: true,
            direction: 'MATCH',
            adjustment_type: null,
            adjustment_amount: 0,
            message: 'Số dư thực tế khớp với sổ sách, không cần điều chỉnh'
        };
    }

    const increase = difference > 0;
    return {
        book_balance: book,
        actual_balance: actual,
        difference,
        matched: false,
        direction: increase ? 'INCREASE' : 'DECREASE',
        adjustment_type: increase ? 'INCOME' : 'EXPENSE',
        adjustment_amount: round(Math.abs(difference)),
        message: increase
            ? `Thực tế nhiều hơn sổ sách ${vnd(difference)} đ, sẽ ghi một khoản thu điều chỉnh`
            : `Thực tế ít hơn sổ sách ${vnd(-difference)} đ, sẽ ghi một khoản chi điều chỉnh`
    };
}

/** Tên danh mục dùng cho bút toán điều chỉnh, theo loại thu/chi. */
function adjustmentCategoryName(type) {
    return String(type || '').toUpperCase() === 'INCOME' ? ADJUST_INCOME_CATEGORY : ADJUST_EXPENSE_CATEGORY;
}

module.exports = { reconcileDelta, adjustmentCategoryName, ADJUST_INCOME_CATEGORY, ADJUST_EXPENSE_CATEGORY, round };
