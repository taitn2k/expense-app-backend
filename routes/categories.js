const router = require('express').Router();
const controller = require('../controllers/categoryController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');

const body = {
    name: [R.required('Tên danh mục'), R.maxLength('Tên danh mục', 60)],
    type: [R.required('Loại danh mục'), R.oneOf('Loại danh mục', ['INCOME', 'EXPENSE'])]
};

router.use(authMiddleware);

router.get('/', asyncHandler(controller.index));
router.post('/', validate({ body }), asyncHandler(controller.store));
router.put('/:id', validate({ body }), asyncHandler(controller.update));
router.delete('/:id', asyncHandler(controller.destroy));

module.exports = router;
