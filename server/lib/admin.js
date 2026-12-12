// 后台统计：直接遍历 store.get() 返回的内存对象做聚合，零依赖、无需数据库。
// 注意：这是同步遍历，数据量涨到几十 MB 后应改为定时预聚合或换 MySQL。
const fs = require('fs');
const store = require('./store');

const DAY = 24 * 60 * 60 * 1000;

function pad(n) { return n < 10 ? '0' + n : String(n); }

function num(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
}

function mask(openid) {
    const s = String(openid || '');
    if (s.length <= 12) return s;
    return s.slice(0, 6) + '…' + s.slice(-4);
}

function dayKey(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function recordDay(r) {
    const s = String(r.date || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const t = num(r.createdAt) || num(r.updatedAt);
    return t ? dayKey(t) : '';
}

function recordTime(r) {
    return num(r.createdAt) || num(r.updatedAt);
}

function collect() {
    const db = store.get();
    const rows = [];
    Object.keys(db.users || {}).forEach(function (openid) {
        const user = db.users[openid] || {};
        const state = user.state || {};
        const records = Array.isArray(state.records) ? state.records : [];
        records.forEach(function (r) { rows.push({ openid: openid, r: r }); });
    });
    return { db: db, rows: rows };
}

function sumBy(rows, predicate) {
    let amount = 0;
    let count = 0;
    rows.forEach(function (item) {
        if (predicate && !predicate(item.r)) return;
        amount += num(item.r.amount);
        count += 1;
    });
    return { amount: Math.round(amount * 100) / 100, count: count };
}

function overview() {
    const c = collect();
    const db = c.db;
    const rows = c.rows;
    const now = Date.now();
    const today = dayKey(now);
    const active7 = {};
    const active30 = {};
    let todayCount = 0;
    let onboarded = 0;
    let lastUpdatedAt = 0;

    Object.keys(db.users || {}).forEach(function (openid) {
        const user = db.users[openid] || {};
        if (user.state && user.state.onboarded) onboarded += 1;
        lastUpdatedAt = Math.max(lastUpdatedAt, num(user.updatedAt));
    });

    rows.forEach(function (item) {
        const r = item.r;
        const t = recordTime(r);
        if (t && now - t <= 7 * DAY) active7[item.openid] = true;
        if (t && now - t <= 30 * DAY) active30[item.openid] = true;
        if (recordDay(r) === today) todayCount += 1;
    });

    const expense = sumBy(rows, function (r) { return r.type !== 'income'; });
    const income = sumBy(rows, function (r) { return r.type === 'income'; });

    let dbSize = 0;
    let dbMtime = 0;
    try {
        const st = fs.statSync(store.DB_FILE);
        dbSize = st.size;
        dbMtime = st.mtimeMs;
    } catch (error) {}

    return {
        users: Object.keys(db.users || {}).length,
        onboarded: onboarded,
        active7: Object.keys(active7).length,
        active30: Object.keys(active30).length,
        records: rows.length,
        todayRecords: todayCount,
        expense: expense.amount,
        expenseCount: expense.count,
        income: income.amount,
        incomeCount: income.count,
        families: (db.families || []).length,
        familyRecords: (db.familyRecords || []).length,
        tokens: Object.keys(db.tokens || {}).length,
        dbSize: dbSize,
        dbMtime: dbMtime,
        lastUpdatedAt: lastUpdatedAt,
        generatedAt: now,
    };
}

function users() {
    const db = collect().db;
    const list = Object.keys(db.users || {}).map(function (openid) {
        const user = db.users[openid] || {};
        const state = user.state || {};
        const growth = state.growth || {};
        const records = Array.isArray(state.records) ? state.records : [];
        const expense = sumBy(records.map(function (r) { return { r: r }; }), function (r) { return r.type !== 'income'; });
        const income = sumBy(records.map(function (r) { return { r: r }; }), function (r) { return r.type === 'income'; });
        let lastAt = 0;
        records.forEach(function (r) { lastAt = Math.max(lastAt, recordTime(r)); });
        const joinedFamilies = (db.families || []).filter(function (f) {
            return (f.members || []).some(function (m) { return m.openid === openid; });
        }).length;
        return {
            id: openid,
            openid: mask(openid),
            onboarded: !!state.onboarded,
            records: records.length,
            expense: expense.amount,
            income: income.amount,
            lastAt: lastAt,
            level: num(growth.level),
            coin: num(growth.coin),
            exp: num(growth.exp),
            streakDays: num(growth.streakDays),
            joinedFamilies: joinedFamilies,
            updatedAt: num(user.updatedAt),
        };
    });
    list.sort(function (a, b) { return b.records - a.records || b.lastAt - a.lastAt; });
    return { list: list, total: list.length };
}

function userDetail(openid) {
    const db = collect().db;
    const user = (db.users || {})[openid];
    if (!user) return null;
    const state = user.state || {};
    const records = (Array.isArray(state.records) ? state.records : []).map(function (r) {
        return {
            id: String(r.id || ''),
            type: r.type === 'income' ? 'income' : 'expense',
            amount: num(r.amount),
            categoryId: String(r.categoryId || ''),
            channel: String(r.channel || ''),
            date: String(r.date || ''),
            note: String(r.note || ''),
            createdAt: recordTime(r),
        };
    });
    records.sort(function (a, b) { return b.createdAt - a.createdAt; });
    const families = (db.families || []).filter(function (f) {
        return (f.members || []).some(function (m) { return m.openid === openid; });
    }).map(function (f) {
        return { id: f._id, name: f.name, inviteCode: f.inviteCode, memberCount: (f.members || []).length };
    });
    return {
        openid: mask(openid),
        onboarded: !!state.onboarded,
        records: records,
        growth: state.growth || {},
        budgets: state.budgets || {},
        goal: state.goal || {},
        settings: state.settings || {},
        taskMarksCount: Object.keys(state.taskMarks || {}).length,
        families: families,
        updatedAt: num(user.updatedAt),
    };
}

function stats() {
    const c = collect();
    const rows = c.rows;
    const now = Date.now();
    const dailyMap = {};
    const monthlyMap = {};
    const categoryMap = {};
    const channelMap = {};
    const buckets = [
        { label: '0-10', min: 0, max: 10, count: 0 },
        { label: '10-50', min: 10, max: 50, count: 0 },
        { label: '50-100', min: 50, max: 100, count: 0 },
        { label: '100-500', min: 100, max: 500, count: 0 },
        { label: '500+', min: 500, max: Infinity, count: 0 },
    ];

    let expense = 0;
    let income = 0;

    rows.forEach(function (item) {
        const r = item.r;
        const amount = num(r.amount);
        const isIncome = r.type === 'income';
        if (isIncome) income += amount; else expense += amount;

        const day = recordDay(r);
        if (day) {
            if (!dailyMap[day]) dailyMap[day] = { date: day, expense: 0, income: 0, count: 0 };
            if (isIncome) dailyMap[day].income += amount; else dailyMap[day].expense += amount;
            dailyMap[day].count += 1;

            const month = day.slice(0, 7);
            if (!monthlyMap[month]) monthlyMap[month] = { month: month, expense: 0, income: 0, count: 0 };
            if (isIncome) monthlyMap[month].income += amount; else monthlyMap[month].expense += amount;
            monthlyMap[month].count += 1;
        }

        if (!isIncome) {
            const cat = String(r.categoryId || 'other_expense');
            if (!categoryMap[cat]) categoryMap[cat] = { id: cat, amount: 0, count: 0 };
            categoryMap[cat].amount += amount;
            categoryMap[cat].count += 1;
        }

        const ch = String(r.channel || 'other');
        if (!channelMap[ch]) channelMap[ch] = { id: ch, amount: 0, count: 0 };
        channelMap[ch].amount += amount;
        channelMap[ch].count += 1;

        for (let i = 0; i < buckets.length; i += 1) {
            if (amount >= buckets[i].min && amount < buckets[i].max) { buckets[i].count += 1; break; }
        }
    });

    const daily = [];
    for (let i = 29; i >= 0; i -= 1) {
        const key = dayKey(now - i * DAY);
        daily.push(dailyMap[key] || { date: key, expense: 0, income: 0, count: 0 });
    }
    const monthly = Object.keys(monthlyMap).sort().slice(-12).map(function (k) { return monthlyMap[k]; });
    const round = function (o) { o.amount = Math.round(o.amount * 100) / 100; return o; };

    return {
        totals: {
            expense: Math.round(expense * 100) / 100,
            income: Math.round(income * 100) / 100,
            net: Math.round((income - expense) * 100) / 100,
            count: rows.length,
        },
        daily: daily,
        monthly: monthly,
        categories: Object.keys(categoryMap).map(function (k) { return round(categoryMap[k]); })
            .sort(function (a, b) { return b.amount - a.amount; }),
        channels: Object.keys(channelMap).map(function (k) { return round(channelMap[k]); })
            .sort(function (a, b) { return b.amount - a.amount; }),
        distribution: buckets,
    };
}

function families() {
    const db = collect().db;
    const records = db.familyRecords || [];
    const list = (db.families || []).map(function (f) {
        const own = records.filter(function (r) { return r.familyId === f._id; });
        let amount = 0;
        own.forEach(function (r) { amount += num(r.amount); });
        return {
            id: f._id,
            name: f.name,
            inviteCode: f.inviteCode,
            owner: mask(f.ownerOpenid),
            memberCount: (f.members || []).length,
            members: (f.members || []).map(function (m) { return { name: m.name, openid: mask(m.openid) }; }),
            recordCount: own.length,
            amount: Math.round(amount * 100) / 100,
            createdAt: num(f.createdAt),
        };
    });
    let totalAmount = 0;
    records.forEach(function (r) { totalAmount += num(r.amount); });
    list.sort(function (a, b) { return b.recordCount - a.recordCount; });
    return { list: list, totalRecords: records.length, totalAmount: Math.round(totalAmount * 100) / 100 };
}

function csvCell(v) {
    const s = String(v === undefined || v === null ? '' : v).replace(/"/g, '""');
    return '"' + s + '"';
}

function csv() {
    const c = collect();
    const lines = ['\ufeff' + ['用户', '日期', '类型', '分类', '渠道', '金额', '备注'].map(csvCell).join(',')];
    c.rows.forEach(function (item) {
        const r = item.r;
        lines.push([
            mask(item.openid),
            String(r.date || ''),
            r.type === 'income' ? '收入' : '支出',
            String(r.categoryId || ''),
            String(r.channel || ''),
            num(r.amount),
            String(r.note || ''),
        ].map(csvCell).join(','));
    });
    return lines.join('\r\n');
}

module.exports = {
    overview: overview,
    users: users,
    userDetail: userDetail,
    stats: stats,
    families: families,
    csv: csv,
};
