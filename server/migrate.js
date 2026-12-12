/**
 * 云开发数据迁移：把云控制台导出的 3 个集合导入自建服务。
 *
 * 用法：
 *   node migrate.js --dry-run    只统计，不写入
 *   node migrate.js              执行导入（幂等，可重复跑）
 *
 * 关键：同一 AppID 下，云开发 cloud.getWXContext().OPENID 与
 * code2Session 拿到的 openid 完全一致，因此无需做用户映射，迁移后用户无感。
 */
const fs = require('fs');
const path = require('path');
const store = require('./lib/store');

const DIR = path.join(__dirname, 'migration');
const DRY = process.argv.indexOf('--dry-run') >= 0;

// 兼容两种导出格式：JSON 数组，或每行一个 JSON（JSON Lines）
function readCollection(name) {
    const file = path.join(DIR, name + '.json');
    if (!fs.existsSync(file)) return [];
    const text = fs.readFileSync(file, 'utf8').trim();
    if (!text) return [];
    if (text.charAt(0) === '[') {
        try { return JSON.parse(text); } catch (e) { return []; }
    }
    return text.split(/\r?\n/).map(function (line) {
        try { return JSON.parse(line); } catch (e) { return null; }
    }).filter(Boolean);
}

function stripServerFields(doc) {
    const copy = Object.assign({}, doc);
    delete copy._id;
    delete copy._openid;
    delete copy._updatedAt;
    return copy;
}

const userStates = readCollection('user_states');
const families = readCollection('families');
const records = readCollection('family_records');

console.log('读取导出文件：');
console.log('  user_states    ' + userStates.length + ' 条');
console.log('  families       ' + families.length + ' 条');
console.log('  family_records ' + records.length + ' 条');

if (DRY) {
    console.log('\n[--dry-run] 未写入任何数据。');
    process.exit(0);
}

const db = store.get();
let userCount = 0;
let familyCount = 0;
let recordCount = 0;

userStates.forEach(function (doc) {
    const openid = doc._openid;
    if (!openid) return;
    db.users[openid] = {
        state: stripServerFields(doc),
        updatedAt: Number(doc._updatedAt) || Date.now(),
    };
    userCount += 1;
});

families.forEach(function (doc) {
    const copy = Object.assign({}, doc);
    if (!copy._id) copy._id = store.makeId('f_');
    const index = db.families.findIndex(function (f) { return f._id === copy._id; });
    if (index >= 0) db.families[index] = copy;
    else db.families.push(copy);
    familyCount += 1;
});

records.forEach(function (doc) {
    const copy = Object.assign({}, doc);
    if (!copy._id) copy._id = store.makeId('r_');
    const index = db.familyRecords.findIndex(function (r) { return r._id === copy._id; });
    if (index >= 0) db.familyRecords[index] = copy;
    else db.familyRecords.push(copy);
    recordCount += 1;
});

store.save().then(function () {
    console.log('\n导入完成：');
    console.log('  users          ' + userCount + ' -> 共 ' + Object.keys(db.users).length);
    console.log('  families       ' + familyCount + ' -> 共 ' + db.families.length);
    console.log('  family_records ' + recordCount + ' -> 共 ' + db.familyRecords.length);
    console.log('数据文件：' + store.DB_FILE);
}).catch(function (error) {
    console.error('写入失败：', error);
    process.exit(1);
});
