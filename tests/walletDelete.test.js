const mockDb = {
    query: jest.fn(),
    connect: jest.fn()
};
jest.mock('../db', () => mockDb);

const db = require('../db');
const walletService = require('../services/walletService');

function setupDeleteDb({ shared = false, activeWallets = 1 } = {}) {
    const client = {
        query: jest.fn(async (sql) => {
            if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 0 };
            if (sql.includes('FROM wallet_members')) return { rows: [{ total: 0 }], rowCount: 1 };
            if (sql.includes('FROM wallets WHERE user_id')) return { rows: [{ total: activeWallets }], rowCount: 1 };
            if (sql.includes('SELECT bill_split_id FROM bill_splits')) return { rows: [], rowCount: 0 };
            if (sql.startsWith('SELECT transfer_id, from_wallet_id')) return { rows: [], rowCount: 0 };
            if (sql.includes('SELECT DISTINCT dp.debt_id')) return { rows: [], rowCount: 0 };
            if (sql.includes('UPDATE users u SET balance')) return { rows: [{ balance: 500 }], rowCount: 1 };
            if (sql.startsWith('DELETE FROM transactions WHERE wallet_id')) return { rows: [{ transaction_id: 1 }, { transaction_id: 2 }], rowCount: 2 };
            if (sql.startsWith('DELETE FROM transfers WHERE')) return { rows: [{ transfer_id: 9 }], rowCount: 1 };
            if (sql.startsWith('DELETE FROM wallets WHERE')) return { rows: [{ wallet_id: 7 }], rowCount: 1 };
            return { rows: [], rowCount: 0 };
        }),
        release: jest.fn()
    };

    db.query.mockResolvedValue({
        rows: [{ wallet_id: 7, user_id: 3, name: 'Ví thử', is_shared: shared }],
        rowCount: 1
    });
    db.connect.mockResolvedValue(client);
    return client;
}

describe('Xóa ví và lịch sử', () => {
    beforeEach(() => jest.clearAllMocks());

    test('xóa ví và trả số lượng dữ liệu đã xóa', async () => {
        const client = setupDeleteDb();
        const result = await walletService.deleteWalletAndHistory(3, 7);

        expect(result.deleted).toEqual({ transactions: 2, transfers: 1, bills: 0, debts: 0, debt_payments: 0 });
        expect(client.query).toHaveBeenCalledWith('DELETE FROM wallets WHERE wallet_id = $1 AND user_id = $2', [7, 3]);
        expect(client.query).toHaveBeenLastCalledWith('COMMIT');
        expect(client.release).toHaveBeenCalled();
    });

    test('không cho xóa ví chia sẻ', async () => {
        const client = setupDeleteDb({ shared: true });

        await expect(walletService.deleteWalletAndHistory(3, 7)).rejects.toThrow('ví chia sẻ');
        expect(client.query).toHaveBeenLastCalledWith('ROLLBACK');
    });

    test('không cho xóa ví hoạt động cuối cùng', async () => {
        const client = setupDeleteDb({ activeWallets: 0 });

        await expect(walletService.deleteWalletAndHistory(3, 7)).rejects.toThrow('ít nhất một ví đang hoạt động');
        expect(client.query).toHaveBeenLastCalledWith('ROLLBACK');
    });
});
