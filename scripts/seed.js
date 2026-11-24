'use strict';

/** 初始化演示账号（已存在则跳过）：npm run seed */
require('../server/config');
const { seedDemo, DB_FILE } = require('../server/db');

const id = seedDemo();
console.log(`演示账号已就绪：demo / 123456（id=${id}）`);
console.log(`数据库：${DB_FILE}`);
console.log('启动服务：npm start  →  http://localhost:3000');