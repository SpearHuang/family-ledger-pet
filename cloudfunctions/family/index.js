// 家庭共享云函数：以管理员身份读写共享家庭数据，绕过前端「仅创建者可读写」限制。
// 前端通过 wx.cloud.callFunction({ name: 'family', data: { action, ... } }) 调用。
// 身份用 cloud.getWXContext().OPENID 识别，客户端无法伪造。

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const FAMILIES = 'families';
const RECORDS = 'family_records';

function ok(data) {
    return { success: true, data: data || null };
}
function fail(message) {
    return { success: false, error: message };
}

function makeInviteCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i += 1) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

async function uniqueInviteCode() {
    for (let i = 0; i < 10; i += 1) {
        const code = makeInviteCode();
        const res = await db.collection(FAMILIES).where({ inviteCode: code }).count().catch(function () { return { total: 0 }; });
        if (res.total === 0) return code;
    }
    return makeInviteCode() + Date.now().toString().slice(-2);
}

// 确保集合存在（首次使用时），忽略「已存在」错误
async function ensureCollections() {
    await Promise.all([FAMILIES, RECORDS].map(function (name) {
        return db.createCollection(name).catch(function () {});
    }));
}

// 找到当前 openid 所属家庭（可能不存在）
async function findMyFamily(openid) {
    const res = await db.collection(FAMILIES).where({
        'members.openid': openid,
    }).limit(1).get().catch(function () { return { data: [] }; });
    return res.data && res.data.length ? res.data[0] : null;
}

function publicFamily(family, openid) {
    if (!family) return null;
    const me = (family.members || []).find(function (m) { return m.openid === openid; });
    return {
        id: family._id,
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

exports.main = async (event) => {
    const wxCtx = cloud.getWXContext();
    const openid = wxCtx.OPENID;
    if (!openid) return fail('无法识别身份，请在微信中打开');

    const action = event.action;

    try {
        await ensureCollections();

        // 创建家庭
        if (action === 'createFamily') {
            const existing = await findMyFamily(openid);
            if (existing) return ok({ family: publicFamily(existing, openid), alreadyIn: true });

            const name = String(event.name || '我的家庭').trim().slice(0, 16) || '我的家庭';
            const inviteCode = await uniqueInviteCode();
            const memberId = 'm_' + Date.now().toString(36);
            const now = Date.now();
            const doc = {
                name: name,
                inviteCode: inviteCode,
                ownerOpenid: openid,
                createdAt: now,
                members: [{ openid: openid, memberId: memberId, name: '我', joinedAt: now }],
            };
            const res = await db.collection(FAMILIES).add({ data: doc });
            return ok({ family: publicFamily(Object.assign({ _id: res._id }, doc), openid), alreadyIn: false });
        }

        // 凭邀请码加入家庭
        if (action === 'joinFamily') {
            const existing = await findMyFamily(openid);
            if (existing) return ok({ family: publicFamily(existing, openid), alreadyIn: true });

            const code = String(event.inviteCode || '').trim().toUpperCase();
            if (code.length !== 6) return fail('邀请码为 6 位，请重新输入');

            const res = await db.collection(FAMILIES).where({ inviteCode: code }).limit(1).get();
            if (!res.data || !res.data.length) return fail('邀请码无效，请核对后重试');

            const family = res.data[0];
            if ((family.members || []).length >= 12) return fail('家庭成员已满（上限 12 人）');

            const memberId = 'm_' + Date.now().toString(36);
            const name = String(event.name || '家人').trim().slice(0, 10) || '家人';
            const members = (family.members || []).concat([{
                openid: openid, memberId: memberId, name: name, joinedAt: Date.now(),
            }]);
            await db.collection(FAMILIES).doc(family._id).update({ data: { members: members } });
            family.members = members;
            return ok({ family: publicFamily(family, openid), alreadyIn: false });
        }

        // 获取我所在的家庭
        if (action === 'getMyFamily') {
            const family = await findMyFamily(openid);
            return ok({ family: publicFamily(family, openid) });
        }

        // 退出家庭（ owner 退出会转让给最早加入的成员；仅剩自己则解散家庭与账目 ）
        if (action === 'leaveFamily') {
            const family = await findMyFamily(openid);
            if (!family) return ok({ left: true });
            const members = family.members || [];
            const remaining = members.filter(function (m) { return m.openid !== openid; });
            if (!remaining.length) {
                await db.collection(FAMILIES).doc(family._id).remove();
                await db.collection(RECORDS).where({ familyId: family._id }).remove().catch(function () {});
                return ok({ left: true, dissolved: true });
            }
            let ownerOpenid = family.ownerOpenid;
            if (ownerOpenid === openid) ownerOpenid = remaining[0].openid;
            await db.collection(FAMILIES).doc(family._id).update({
                data: { members: remaining, ownerOpenid: ownerOpenid },
            });
            return ok({ left: true, dissolved: false });
        }

        // 修改自己在家庭里的昵称
        if (action === 'updateMyName') {
            const family = await findMyFamily(openid);
            if (!family) return fail('你还没有加入家庭');
            const name = String(event.name || '').trim().slice(0, 10);
            if (!name) return fail('昵称不能为空');
            const members = (family.members || []).map(function (m) {
                if (m.openid === openid) return Object.assign({}, m, { name: name });
                return m;
            });
            await db.collection(FAMILIES).doc(family._id).update({ data: { members: members } });
            family.members = members;
            return ok({ family: publicFamily(family, openid) });
        }

        // 添加家庭共享账目
        if (action === 'addRecord') {
            const family = await findMyFamily(openid);
            if (!family) return fail('你还没有加入家庭');
            const me = (family.members || []).find(function (m) { return m.openid === openid; });
            if (!me) return fail('成员信息异常，请退出后重新加入');

            const amount = Number(event.amount);
            if (!Number.isFinite(amount) || amount <= 0) return fail('金额必须大于 0');
            const type = event.type === 'income' ? 'income' : 'expense';
            const doc = {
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
            const res = await db.collection(RECORDS).add({ data: doc });
            return ok({ id: res._id });
        }

        // 删除家庭账目（仅本人或创建者可删）
        if (action === 'deleteRecord') {
            const family = await findMyFamily(openid);
            if (!family) return fail('你还没有加入家庭');
            const id = String(event.id || '');
            if (!id) return fail('缺少账目 ID');
            const res = await db.collection(RECORDS).doc(id).get().catch(function () { return null; });
            if (!res || !res.data) return fail('账目不存在或已被删除');
            const rec = res.data;
            if (rec.familyId !== family._id) return fail('无权操作此账目');
            if (rec._openid !== openid && family.ownerOpenid !== openid) return fail('只能删除自己记的账');
            await db.collection(RECORDS).doc(id).remove();
            return ok({ removed: true });
        }

        // 获取家庭账目（全家共享，可按成员筛选）
        if (action === 'getRecords') {
            const family = await findMyFamily(openid);
            if (!family) return ok({ records: [], family: null });
            const where = { familyId: family._id };
            if (event.memberId && event.memberId !== 'all') where.memberId = String(event.memberId);
            const limit = Math.min(500, Math.max(1, Number(event.limit) || 300));
            const res = await db.collection(RECORDS).where(where)
                .orderBy('date', 'desc').orderBy('createdAt', 'desc').limit(limit).get();
            const records = (res.data || []).map(function (r) {
                return Object.assign({}, r, {
                    canDelete: r._openid === openid || family.ownerOpenid === openid,
                });
            });
            return ok({ records: records, family: publicFamily(family, openid) });
        }

        // 生成指向「体验版」的小程序码（长期有效，体验成员可扫）
        // checkPath=false 允许未发布正式版；envVersion=trial 指向当前体验版。
        if (action === 'getTrialQrcode') {
            const wxacode = await cloud.openapi.wxacode.getUnlimited({
                scene: 'trial',
                page: 'pages/index/index',
                checkPath: false,
                envVersion: 'trial',
                width: 430,
            });
            const buffer = wxacode.buffer || (wxacode.result && wxacode.result.buffer);
            if (!buffer) return fail('未获取到小程序码图片数据');
            const uploaded = await cloud.uploadFile({
                cloudPath: 'qrcode/trial-v2.png',
                fileContent: buffer,
            });
            return ok({ fileID: uploaded.fileID, bytes: buffer.length });
        }

        return fail('未知操作：' + String(action));
    } catch (error) {
        return fail(error && error.message ? error.message : '操作失败，请稍后重试');
    }
};
