'use strict';

/** 重置演示账号数据（保留其他用户）：npm run reset */
require('../server/config');
const { get, run, seedDemo } = require('../server/db');

const demo = get("SELECT id FROM users WHERE username = 'demo'");
if (demo) {
  run('DELETE FROM users WHERE id = ?', [demo.id]);
  console.log('已删除旧演示账号及其流水');
}
const id = seedDemo();
console.log(`演示账号已重建：demo / 123456（id=${id}）`);
console.log('提示：重新启动页面即可看到全新的示例数据。');