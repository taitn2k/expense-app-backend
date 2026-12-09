const debtMath = require('../services/debtMath');

describe('Tính lãi và lịch trả nợ', () => {
    test('lãi suất 0 chia đều gốc theo kỳ', () => {
        const schedule = debtMath.buildSchedule({ principal: 12000000, annualRate: 0, termMonths: 12, startDate: '2026-01-01' });
        expect(schedule).toHaveLength(12);
        expect(schedule[0].principal).toBe(1000000);
        expect(schedule[11].remaining_principal).toBe(0);
        expect(schedule.every((item) => item.interest === 0)).toBe(true);
    });

    test('lãi đơn: lãi giảm dần theo dư nợ, tổng gốc trả đủ', () => {
        const schedule = debtMath.buildSchedule({
            principal: 12000000, annualRate: 12, termMonths: 12, interestType: 'SIMPLE', startDate: '2026-01-01'
        });
        const totalPrincipal = schedule.reduce((sum, item) => sum + item.principal, 0);
        expect(totalPrincipal).toBeCloseTo(12000000, 2);
        // Kỳ đầu lãi = 12tr * 12%/12 = 120.000
        expect(schedule[0].interest).toBeCloseTo(120000, 2);
        expect(schedule[1].interest).toBeLessThan(schedule[0].interest);
        expect(schedule[0].due_date).toBe('2026-02-01');
        expect(schedule[11].remaining_principal).toBe(0);
    });

    test('lãi kép: số tiền trả mỗi kỳ bằng nhau', () => {
        const schedule = debtMath.buildSchedule({
            principal: 10000000, annualRate: 12, termMonths: 10, interestType: 'COMPOUND', startDate: '2026-01-01'
        });
        const first = schedule[0].payment;
        schedule.slice(0, 9).forEach((item) => expect(item.payment).toBeCloseTo(first, 1));
        expect(schedule[9].remaining_principal).toBe(0);
    });

    test('khoản nợ không kỳ hạn trả một lần', () => {
        const schedule = debtMath.buildSchedule({ principal: 5000000, annualRate: 12, termMonths: 0, startDate: '2026-01-01' });
        expect(schedule).toHaveLength(1);
        expect(schedule[0].payment).toBeCloseTo(5050000, 2);
        expect(schedule[0].remaining_principal).toBe(0);
    });

    test('installmentAmount trả null khi không có kỳ hạn', () => {
        expect(debtMath.installmentAmount({ principal: 1000000, annualRate: 10, termMonths: 0 })).toBeNull();
    });

    test('splitPayment trả lãi trước rồi mới tới gốc', () => {
        const split = debtMath.splitPayment({ outstandingPrincipal: 1000000, outstandingInterest: 50000, amount: 30000 });
        expect(split.interest_part).toBe(30000);
        expect(split.principal_part).toBe(0);

        const split2 = debtMath.splitPayment({ outstandingPrincipal: 1000000, outstandingInterest: 50000, amount: 200000 });
        expect(split2.interest_part).toBe(50000);
        expect(split2.principal_part).toBe(150000);
    });

    test('allocatePayment phân bổ theo kỳ trả nợ rồi mới tới gốc', () => {
        const schedule = debtMath.buildSchedule({ principal: 12000000, annualRate: 12, termMonths: 12, startDate: '2026-01-01' });

        // Trả đúng một kỳ: lãi 120.000 + gốc 1.000.000
        const oneInstallment = debtMath.allocatePayment({ schedule, paidInstallmentsCount: 0, amount: 1120000 });
        expect(oneInstallment.interest_part).toBeCloseTo(120000, 2);
        expect(oneInstallment.principal_part).toBeCloseTo(1000000, 2);
        expect(oneInstallment.extra_principal).toBe(0);

        // Trả vượt cả lịch: phần dư tính vào gốc
        const total = schedule.reduce((sum, item) => sum + item.payment, 0);
        const overpay = debtMath.allocatePayment({ schedule, paidInstallmentsCount: 0, amount: total + 500000 });
        expect(overpay.principal_part).toBeCloseTo(12500000, 2);
        expect(overpay.extra_principal).toBeCloseTo(500000, 2);
    });

    test('trả một kỳ thành nhiều lần vẫn phân bổ đúng lãi và gốc còn lại', () => {
        const schedule = debtMath.buildSchedule({ principal: 12000000, annualRate: 12, termMonths: 12, startDate: '2026-01-01' });
        const firstPart = debtMath.allocatePayment({ schedule, paidAmount: 0, amount: 560000 });
        const secondPart = debtMath.allocatePayment({ schedule, paidAmount: 560000, amount: 560000 });

        expect(firstPart).toEqual({ interest_part: 60000, principal_part: 500000, extra_principal: 0 });
        expect(secondPart).toEqual({ interest_part: 60000, principal_part: 500000, extra_principal: 0 });
    });

    test('paidInstallments suy ra số kỳ đã trả từ số gốc đã trả', () => {
        const schedule = debtMath.buildSchedule({ principal: 12000000, annualRate: 0, termMonths: 12, startDate: '2026-01-01' });
        expect(debtMath.paidInstallments(schedule, 0)).toBe(0);
        expect(debtMath.paidInstallments(schedule, 1000000)).toBe(1);
        expect(debtMath.paidInstallments(schedule, 2500000)).toBe(2);
        expect(debtMath.paidInstallments(schedule, 12000000)).toBe(12);
    });

    test('summarizeDebt tổng hợp tiến độ trả nợ', () => {
        const summary = debtMath.summarizeDebt({
            principal: 12000000,
            annualRate: 12,
            termMonths: 12,
            interestType: 'SIMPLE',
            startDate: '2026-01-01',
            payments: [
                { amount: 1120000, principal_part: 1000000, interest_part: 120000 },
                { amount: 1110000, principal_part: 1000000, interest_part: 110000 }
            ]
        });
        expect(summary.paid_amount).toBe(2230000);
        expect(summary.outstanding_principal).toBe(10000000);
        expect(summary.paid_installments).toBe(2);
        expect(summary.installment_count).toBe(12);
        expect(summary.next_due_date).toBe('2026-04-01');
        expect(summary.progress_percent).toBeGreaterThan(0);
        expect(summary.total_payable).toBeGreaterThan(12000000);
    });

    test('kỳ chỉ được xem là đã trả đủ khi đã trả đủ tổng tiền kỳ', () => {
        const schedule = debtMath.buildSchedule({ principal: 12000000, annualRate: 12, termMonths: 12, startDate: '2026-01-01' });
        expect(debtMath.paidPeriodsByAmount(schedule, 1119999)).toBe(0);
        expect(debtMath.paidPeriodsByAmount(schedule, 1120000)).toBe(1);
    });
});
