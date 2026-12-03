const currencyService = require('../services/currencyService');

/** GET /api/currencies */
async function index(req, res) {
    res.json({ base_currency: require('../config').defaultCurrency, currencies: await currencyService.listCurrencies() });
}

/** PUT /api/currencies/:code - cập nhật tỷ giá (quy về tiền tệ gốc) */
async function update(req, res) {
    const currency = await currencyService.updateRate(req.params.code, req.body.rate_to_vnd);
    res.json({ message: 'Đã cập nhật tỷ giá', currency });
}

module.exports = { index, update };
