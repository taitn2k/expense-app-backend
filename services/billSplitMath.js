const { badRequest } = require('../utils/errors');

const PERSONAL_LABELS = new Set(['me', 'toi', 'tôi']);

function toCents(value, label) {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) throw badRequest(`${label} phải lớn hơn 0`);
    return Math.round(amount * 100);
}

function normalizeParticipants(rawParticipants) {
    if (!Array.isArray(rawParticipants) || rawParticipants.length === 0) {
        throw badRequest('Thêm ít nhất một người bạn vào hóa đơn');
    }
    if (rawParticipants.length > 50) throw badRequest('Mỗi hóa đơn tối đa 50 người bạn');

    const names = rawParticipants.map((value) => String(value || '').trim());
    if (names.some((name) => !name || name.length > 120)) throw badRequest('Tên người tham gia không hợp lệ');
    const unique = new Set(names.map((name) => name.toLocaleLowerCase('vi')));
    if (unique.size !== names.length) throw badRequest('Tên người tham gia không được trùng nhau');
    if (names.some((name) => PERSONAL_LABELS.has(name.toLocaleLowerCase('vi')))) {
        throw badRequest('Dùng tên "Tôi" cho phần của bạn, không thêm vào danh sách bạn bè');
    }
    return names;
}

function calculate(data = {}) {
    const billName = String(data.bill_name || '').trim();
    if (!billName) throw badRequest('Tên hóa đơn là bắt buộc');
    if (billName.length > 120) throw badRequest('Tên hóa đơn không được vượt quá 120 ký tự');

    const totalCents = toCents(data.total_amount, 'Tổng hóa đơn');
    const participants = normalizeParticipants(data.participants);
    const payerInput = String(data.payer || 'Tôi').trim();
    const payer = PERSONAL_LABELS.has(payerInput.toLocaleLowerCase('vi'))
        ? 'Tôi'
        : participants.find((name) => name.toLocaleLowerCase('vi') === payerInput.toLocaleLowerCase('vi'));
    if (!payer) throw badRequest('Người thanh toán phải là bạn hoặc người tham gia hóa đơn');
    const mode = String(data.mode || '').toUpperCase();
    if (!['EQUAL', 'ITEMS'].includes(mode)) throw badRequest('Cách chia chỉ nhận EQUAL hoặc ITEMS');

    let myCents = 0;
    const friendCents = new Map(participants.map((name) => [name, 0]));
    let normalizedItems = [];

    if (mode === 'EQUAL') {
        const peopleCount = participants.length + 1;
        const each = Math.floor(totalCents / peopleCount);
        if (each < 1) throw badRequest('Tổng hóa đơn quá nhỏ so với số người tham gia');
        myCents = each + (totalCents % peopleCount);
        participants.forEach((name) => friendCents.set(name, each));
    } else {
        if (!Array.isArray(data.items) || data.items.length === 0) throw badRequest('Thêm các món cần chia');
        if (data.items.length > 200) throw badRequest('Mỗi hóa đơn tối đa 200 món');
        let itemTotal = 0;
        normalizedItems = data.items.map((item) => {
            const person = String(item && item.person || '').trim();
            const label = String(item && item.label || '').trim();
            if (!label || label.length > 120) throw badRequest('Tên món không hợp lệ');
            const cents = toCents(item && item.amount, `Số tiền món "${label}"`);
            itemTotal += cents;
            if (PERSONAL_LABELS.has(person.toLocaleLowerCase('vi'))) {
                myCents += cents;
                return { person: 'Tôi', label, amount: cents / 100 };
            }
            const friendName = participants.find((name) => name.toLocaleLowerCase('vi') === person.toLocaleLowerCase('vi'));
            if (!friendName) throw badRequest(`Người nhận món "${label}" không có trong danh sách`);
            friendCents.set(friendName, friendCents.get(friendName) + cents);
            return { person: friendName, label, amount: cents / 100 };
        });
        if (itemTotal !== totalCents) throw badRequest('Tổng các món phải bằng tổng hóa đơn');
    }

    return {
        bill_name: billName,
        total_amount: totalCents / 100,
        mode,
        payer,
        my_share: myCents / 100,
        participants: participants.map((name) => ({ name, share: friendCents.get(name) / 100 }))
            .filter((person) => person.share > 0),
        items: normalizedItems
    };
}

module.exports = { calculate, toCents };
