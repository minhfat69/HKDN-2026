const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

function findMysqldump() {
  const candidates = [
    process.env.MYSQLDUMP_PATH,
    'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin\\mysqldump.exe',
    'C:\\Program Files\\MySQL\\MySQL Server 8.4\\bin\\mysqldump.exe',
    'C:\\xampp\\mysql\\bin\\mysqldump.exe',
    'C:\\Program Files\\MariaDB 11.4\\bin\\mysqldump.exe',
    'mysqldump'
  ].filter(Boolean);

  for (const bin of candidates) {
    if (bin === 'mysqldump' || fs.existsSync(bin)) return bin;
  }
  throw new Error('Không tìm thấy mysqldump.exe. Hãy cài MySQL Server/XAMPP hoặc đặt biến MYSQLDUMP_PATH.');
}

function cleanSqlDump(rawSql) {
  // 1. Tương thích cả MySQL 8.0 lẫn XAMPP / MariaDB / phpMyAdmin
  let sql = rawSql.replace(/utf8mb4_0900_ai_ci/g, 'utf8mb4_unicode_ci');

  // 2. Dọn các UNIQUE KEY lặp do Sequelize sync({ alter: true }) sinh ra (vd: barcode_2..barcode_20)
  sql = sql.replace(/CREATE TABLE `[^`]+` \([\s\S]*?\) ENGINE=/g, (block) => {
    const lines = block.split(/\r?\n/);
    const seenUniqueCols = new Set();
    const kept = [];

    for (const line of lines) {
      const m = line.match(/^\s*UNIQUE KEY `[^`]+` \(([^)]+)\),?\s*$/);
      if (m) {
        const colSig = m[1].trim();
        if (seenUniqueCols.has(colSig)) continue;
        seenUniqueCols.add(colSig);
      }
      kept.push(line);
    }

    // Xóa dấu phẩy cuối dòng ngay trước dòng ') ENGINE='
    for (let i = kept.length - 1; i >= 0; i--) {
      if (/^\)\s*ENGINE=/.test(kept[i])) {
        if (i > 0) kept[i - 1] = kept[i - 1].replace(/,\s*$/, '');
        break;
      }
    }
    return kept.join('\n');
  });

  return sql;
}

function main() {
  const host = process.env.DB_HOST || 'localhost';
  const port = String(process.env.DB_PORT || '3306');
  const user = process.env.DB_USER || 'root';
  const pass = process.env.DB_PASSWORD || process.env.DB_PASS || '';
  const dbName = process.env.DB_NAME || 'appdatmon';
  const outFile = path.resolve(__dirname, '../appdatmon_export.sql');
  const mysqldump = findMysqldump();

  const args = [
    '-h', host,
    '-P', port,
    '-u', user,
    '--default-character-set=utf8mb4',
    '--single-transaction',
    '--routines',
    '--triggers',
    '--set-gtid-purged=OFF',
    '--column-statistics=0',
    '--add-drop-database',
    '--databases', dbName
  ];

  const rawSql = execFileSync(mysqldump, args, {
    env: { ...process.env, MYSQL_PWD: pass },
    encoding: 'utf8',
    maxBuffer: 100 * 1024 * 1024
  });

  const cleanSql = cleanSqlDump(rawSql);
  fs.writeFileSync(outFile, cleanSql, 'utf8');

  const tables = [...cleanSql.matchAll(/CREATE TABLE `([^`]+)`/g)].map(m => m[1]);
  const dataTables = [...new Set([...cleanSql.matchAll(/INSERT INTO `([^`]+)`/g)].map(m => m[1]))];
  const sizeKb = (fs.statSync(outFile).size / 1024).toFixed(1);

  console.log(`✅ Đã xuất database "${dbName}" thành công!`);
  console.log(`   File: ${outFile} (${sizeKb} KB)`);
  console.log(`   Tổng số bảng: ${tables.length} (${tables.join(', ')})`);
  console.log(`   Bảng có dữ liệu (${dataTables.length}): ${dataTables.join(', ')}`);
}

main();
