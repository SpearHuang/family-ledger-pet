// 家庭共享业务逻辑：从 cloudfunctions/family/index.js 完整迁移。
// 保持 action 名、入参、返回结构（{success,data} / {success:false,error}）不变，
// 小程序端 family-cloud.js 只需换底层通道，页面零改动。
const fs = require('fs');
const path = require('path');
const store = require('./store');
const wx = require('./wx');
const config = require('../config');

function ok(data) { return { success: true, data: data || null }; }
function fail(message) { return { success: false, error: message }; }

function makeInviteCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i += 1) code += chars.charAt(Math.floor(Math.random() * chars.length));
    return code;
}

function uniqueInviteCode(db) {
    for (let i = 0; i < 10; i += 1) {
        const code = makeInviteCode();
        if (!db.families.some(function (f) { return f.inviteCode === code; })) return code;
    }
    return makeInviteCode() + Date.now().toString().slice(-2);
}

function findMyFamily(db, openid) {
    return db.families.find(function (f) {
        return (f.members || []).some(function (m) { return m.openid === openid; });
    }) || null;
}

function publicFamily(family, openid) {
    if (!family) return null;
    const me = (family.members || []).find(function (m) { return m.openid === openid; });
    return {
        id: family._id || family.id,
        name: family.name,
        inviteCode: family.inviteCode,
        ownerOpenid: family.ownerOpenid,
        createdAt: family.createdAt,
        members: (family.members || []).map(function (m) {
            return {
                memberId: m.memberId,
                name: m.name,
                isMe: m.openid === openid,
                isOwner: m.openid === family.ownerOpenid,
                joinedAt: m.joinedAt,
            };
        }),
        myMemberId: me ? me.memberId : '',
        myName: me ? me.name : '',
    };
}

function publicRecord(r, openid, family) {
    return Object.assign({}, r, {
        canDelete: r._openid === openid || family.ownerOpenid === openid,
    });
}

async function handle(action, event, openid) {
    const db = store.get();

    if (action === 'createFamily') {
        const existing = findMyFamily(db, openid);
        if (existing) return ok({ family: publicFamily(existing, openid), alreadyIn: true });

        const name = String(event.name || '我的家庭').trim().slice(0, 16) || '我的家庭';
        const inviteCode = uniqueInviteCode(db);
        const memberId = 'm_' + Date.now().toString(36);
        const now = Date.now();
        const doc = {
            _id: store.makeId('f_'),
            name: name,
            inviteCode: inviteCode,
            ownerOpenid: openid,
            createdAt: now,
            members: [{ openid: openid, memberId: memberId, name: '我', joinedAt: now }],
        };
        await store.mutate(function () { db.families.push(doc); });
        return ok({ family: publicFamily(doc, openid), alreadyIn: false });
    }

    if (action === 'joinFamily') {
        const existing = findMyFamily(db, openid);
        if (existing) return ok({ family: publicFamily(existing, openid), alreadyIn: true });

        const code = String(event.inviteCode || '').trim().toUpperCase();
        if (code.length !== 6) return fail('邀请码为 6 位，请重新输入');
        const family = db.families.find(function (f) { return f.inviteCode === code; });
        if (!family) return fail('邀请码无效，请核对后重试');
        if ((family.members || []).length >= 12) return fail('家庭成员已满（上限 12 人）');

        const memberId = 'm_' + Date.now().toString(36);
        const name = String(event.name || '家人').trim().slice(0, 10) || '家人';
        await store.mutate(function () {
            family.members = (family.members || []).concat([{
                openid: openid, memberId: memberId, name: name, joinedAt: Date.now(),
            }]);
        });
        return ok({ family: publicFamily(family, openid), alreadyIn: false });
    }

    if (action === 'getMyFamily') {
        return ok({ family: publicFamily(findMyFamily(db, openid), openid) });
    }

    if (action === 'leaveFamily') {
        const family = findMyFamily(db, openid);
        if (!family) return ok({ left: true });
        const remaining = (family.members || []).filter(function (m) { return m.openid !== openid; });
        if (!remaining.length) {
            await store.mutate(function () {
                db.families = db.families.filter(function (f) { return f._id !== family._id; });
                db.familyRecords = db.familyRecords.filter(function (r) { return r.familyId !== family._id; });
            });
            return ok({ left: true, dissolved: true });
        }
        let ownerOpenid = family.ownerOpenid;
        if (ownerOpenid === openid) ownerOpenid = remaining[0].openid;
        await store.mutate(function () {
            family.members = remaining;
            family.ownerOpenid = ownerOpenid;
        });
        return ok({ left: true, dissolved: false });
    }

    if (action === 'updateMyName') {
        const family = findMyFamily(db, openid);
        if (!family) return fail('你还没有加入家庭');
        const name = String(event.name || '').trim().slice(0, 10);
        if (!name) return fail('昵称不能为空');
        await store.mutate(function () {
            family.members = (family.members || []).map(function (m) {
                return m.openid === openid ? Object.assign({}, m, { name: name }) : m;
            });
        });
        return ok({ family: publicFamily(family, openid) });
    }

    if (action === 'addRecord') {
        const family = findMyFamily(db, openid);
        if (!family) return fail('你还没有加入家庭');
        const me = (family.members || []).find(function (m) { return m.openid === openid; });
        if (!me) return fail('成员信息异常，请退出后重新加入');

        const amount = Number(event.amount);
        if (!Number.isFinite(amount) || amount <= 0) return fail('金额必须大于 0');
        const type = event.type === 'income' ? 'income' : 'expense';
        const doc = {
            _id: store.makeId('r_'),
            familyId: family._id,
            memberId: me.memberId,
            memberName: me.name,
            type: type,
            amount: Math.round((amount + Number.EPSILON) * 100) / 100,
            categoryId: String(event.categoryId || (type === 'income' ? 'other_income' : 'other_expense')),
            channel: String(event.channel || 'other'),
            date: String(event.date || ''),
            note: String(event.note || '').slice(0, 30),
            createdAt: Date.now(),
            _openid: openid,
        };
        await store.mutate(function () { db.familyRecords.push(doc); });
        return ok({ id: doc._id });
    }

    if (action === 'deleteRecord') {
        const family = findMyFamily(db, openid);
        if (!family) return fail('你还没有加入家庭');
        const id = String(event.id || '');
        if (!id) return fail('缺少账目 ID');
        const rec = db.familyRecords.find(function (r) { return r._id === id; });
        if (!rec) return fail('账目不存在或已被删除');
        if (rec.familyId !== family._id) return fail('无权操作此账目');
        if (rec._openid !== openid && family.ownerOpenid !== openid) return fail('只能删除自己记的账');
        await store.mutate(function () {
            db.familyRecords = db.familyRecords.filter(function (r) { return r._id !== id; });
        });
        return ok({ removed: true });
    }

    if (action === 'getRecords') {
        const family = findMyFamily(db, openid);
        if (!family) return ok({ records: [], family: null });
        const memberId = event.memberId && event.memberId !== 'all' ? String(event.memberId) : '';
        const limit = Math.min(500, Math.max(1, Number(event.limit) || 300));
        const records = db.familyRecords
            .filter(function (r) { return r.familyId === family._id && (!memberId || r.memberId === memberId); })
            .sort(function (a, b) {
                if (a.date !== b.date) return a.date < b.date ? 1 : -1;
                return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
            })
            .slice(0, limit)
            .map(function (r) { return publicRecord(r, openid, family); });
        return ok({ records: records, family: publicFamily(family, openid) });
    }

    // 云函数原实现用 cloud.openapi.wxacode.getUnlimited + 云存储 fileID。
    // 自建版改用 HTTPS 开放接口生成，落盘到 data/qrcode/ 并由 /api/qrcode/trial.png 提供访问。
    if (action === 'getTrialQrcode') {
        const buffer = await wx.getWxacodeUnlimit({
            scene: 'trial',
            page: 'pages/index/index',
            checkPath: false,
            envVersion: 'trial',
            width: 430,
        });
        const dir = path.join(config.DATA_DIR, 'qrcode');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'trial.png'), buffer);
        return ok({ url: '/api/qrcode/trial.png', bytes: buffer.length });
    }

    return fail('未知操作：' + String(action));
}

module.exports = { handle, findMyFamily, publicFamily };
