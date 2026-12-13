const router = require('express').Router();

router.use('/auth', require('./auth'));
router.use('/categories', require('./categories'));
router.use('/transactions', require('./transactions'));
router.use('/wallets', require('./wallets'));
router.use('/budgets', require('./budgets'));
router.use('/recurring', require('./recurring'));
router.use('/debts', require('./debts'));
router.use('/goals', require('./goals'));
router.use('/reports', require('./reports'));
router.use('/insights', require('./insights'));
router.use('/stats', require('./stats'));
router.use('/exports', require('./exports'));
router.use('/backup', require('./backup'));
router.use('/sync', require('./sync'));
router.use('/currencies', require('./currencies'));
router.use('/feedback', require('./feedback'));

module.exports = router;
