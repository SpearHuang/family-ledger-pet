// JSON 文件持久化：内存缓存 + 串行写队列 + 原子替换，避免并发写覆盖。
const fs = require('fs');
const path = require('path');
const config = require('../config');

const DB_FILE = path.join(config.DATA_DIR, 'db.json');

function empty() {
    return {
        users: {},          // { [openid]: { state, updatedAt } }
        families: [],       // 与云集合 families 字段一致
        familyRecords: [],  // 与云集合 family_records 字段一致
        tokens: {},         // { [token]: { openid, expiresAt } }
    };
}

let db = null;
let writeChain = Promise.resolve();

function load() {
    if (db) return db;
    try {
        db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    } catch (error) {
        db = empty();
    }
    const base = empty();
    Object.keys(base).forEach(function (k) {
        if (db[k] === undefined || db[k] === null) db[k] = base[k];
    });
    return db;
}

function get() {
    return load();
}

function save() {
    writeChain = writeChain.catch(function () {}).then(function () {
        fs.mkdirSync(config.DATA_DIR, { recursive: true });
        const tmp = DB_FILE + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(db), 'utf8');
        fs.renameSync(tmp, DB_FILE);
    });
    return writeChain;
}

// 修改数据并保证落盘；返回 Promise
function mutate(fn) {
    const result = fn(load());
    return save().then(function () { return result; });
}

function makeId(prefix) {
    return (prefix || '') + Date.now().toString(36) + require('crypto').randomBytes(4).toString('hex');
}

module.exports = { get, save, mutate, makeId, DB_FILE };
