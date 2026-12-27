// 生成与博客后台一致的 PBKDF2 密码哈希（适用于 ADMIN_PASSWORD_HASH）
// 用法：node scripts/hash-password.mjs 你的密码
import { randomBytes, pbkdf2Sync } from 'node:crypto';

const password = process.argv[2];
if (!password || password.length < 8) {
  console.error('用法: node scripts/hash-password.mjs <密码（至少 8 位）>');
  process.exit(1);
}
const salt = randomBytes(16).toString('hex');
const hash = pbkdf2Sync(password, salt, 100000, 32, 'sha256').toString('hex');
console.log(`pbkdf2$100000$${salt}$${hash}`);
