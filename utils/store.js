// 本地数据层：账目、预算、储蓄目标、成长奖励、任务成就、备份恢复
// 页面只调用本模块的方法，不直接读写 wx.setStorageSync。

const CONFIG = require('./config');
const D = require('./date');
const cloudSync = require('./cloud-sync');

const STORAGE_KEY = 'family-ledger-state-v1';
const STATE_VERSION = 1;

function defaultState() {
    return {
        version: STATE_VERSION,
        onboarded: false,
        records: [],
        budgets: {},
        goal: {
            name: '家庭储蓄计划',
            targetAmount: 0,
            savedAmount: 0,
            deadlineMonth: '',
            createdAt: Date.now(),
            rewarded: false,
        },
        growth: {
            level: 1,
            exp: 0,
            coin: 0,
            diamond: 0,
            streakDays: 0,
            lastCheckinDate: '',
            petId: 'cat',
            mood: 'normal',
            fullness: 60,
            growthNodes: 0,
            unlockedDecorIds: [],
            decorSlots: { skin: '', furniture: '', wall: '', ornament: '' },
            rewardedAchievements: [],
            rewardedTasks: {},
        },
        settings: {
            familyName: '我的家庭',
            privacyAccepted: false,
        },
        taskMarks: {},
    };
}

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function round2(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function normalize(raw) {
    const base = defaultState();
    if (!isObject(raw)) {
        return base;
    }
    const state = clone(base);
    state.onboarded = raw.onboarded === true;

    if (Array.isArray(raw.records)) {
        state.records = raw.records.filter(isValidRecord).map(function (item) {
            return {
                id: String(item.id),
                type: item.type === 'income' ? 'income' : 'expense',
                amount: round2(item.amount),
                categoryId: String(item.categoryId || 'other_expense'),
                channel: String(item.channel || 'other'),
                memberId: 'me',
                date: String(item.date || D.dateTimeKey(new Date())),
                note: String(item.note || '').slice(0, 30),
                createdAt: Number(item.createdAt) || Date.now(),
                updatedAt: Number(item.updatedAt) || Number(item.createdAt) || Date.now(),
                reward: isObject(item.reward) ? {
                    coin: Math.max(0, Number(item.reward.coin) || 0),
                    exp: Math.max(0, Number(item.reward.exp) || 0),
                } : { coin: 0, exp: 0 },
            };
        });
    }

    if (isObject(raw.budgets)) {
        Object.keys(raw.budgets).forEach(function (key) {
            const item = raw.budgets[key];
            if (!isObject(item)) {
                return;
            }
            state.budgets[key] = {
                total: Math.max(0, round2(item.total)),
                categories: isObject(item.categories) ? item.categories : {},
            };
        });
    }

    if (isObject(raw.goal)) {
        state.goal = Object.assign({}, base.goal, raw.goal);
        state.goal.targetAmount = Math.max(0, round2(state.goal.targetAmount));
        state.goal.savedAmount = Math.max(0, round2(state.goal.savedAmount));
        state.goal.rewarded = state.goal.rewarded === true;
    }

    if (isObject(raw.growth)) {
        state.growth = Object.assign({}, base.growth, raw.growth);
        state.growth.level = Math.max(1, Math.floor(Number(state.growth.level) || 1));
        state.growth.exp = Math.max(0, Math.floor(Number(state.growth.exp) || 0));
        state.growth.coin = Math.max(0, Math.floor(Number(state.growth.coin) || 0));
        state.growth.diamond = Math.max(0, Math.floor(Number(state.growth.diamond) || 0));
        state.growth.streakDays = Math.max(0, Math.floor(Number(state.growth.streakDays) || 0));
        state.growth.fullness = Math.min(100, Math.max(0, Math.floor(Number(state.growth.fullness) || 0)));
        state.growth.growthNodes = Math.max(0, Math.floor(Number(state.growth.growthNodes) || 0));
        state.growth.unlockedDecorIds = Array.isArray(state.growth.unlockedDecorIds) ? state.growth.unlockedDecorIds : [];
        state.growth.decorSlots = Object.assign({}, base.growth.decorSlots, isObject(state.growth.decorSlots) ? state.growth.decorSlots : {});
        state.growth.rewardedAchievements = Array.isArray(state.growth.rewardedAchievements) ? state.growth.rewardedAchievements : [];
        state.growth.rewardedTasks = isObject(state.growth.rewardedTasks) ? state.growth.rewardedTasks : {};
        if (!findPet(state.growth.petId)) {
            state.growth.petId = 'cat';
        }
    }

    if (isObject(raw.settings)) {
        state.settings = Object.assign({}, base.settings, raw.settings);
    }
    if (isObject(raw.taskMarks)) {
        state.taskMarks = raw.taskMarks;
    }
    return state;
}

function isValidRecord(item) {
    return isObject(item)
        && (typeof item.id === 'string' || typeof item.id === 'number')
        && (item.type === 'expense' || item.type === 'income')
        && Number(item.amount) > 0;
}

function readState() {
    try {
        const raw = wx.getStorageSync(STORAGE_KEY);
        if (!raw) {
            return defaultState();
        }
        return normalize(raw);
    } catch (error) {
        return defaultState();
    }
}

function writeState(state) {
    try {
        wx.setStorageSync(STORAGE_KEY, state);
        // 云端不可用时 schedulePush 内部直接返回，不影响本地写入。
        cloudSync.schedulePush(state);
        return null;
    } catch (error) {
        return { code: 'STORAGE_ERROR', message: '本地存储写入失败，请导出备份后清理空间' };
    }
}

function getState() {
    return readState();
}

function findPet(id) {
    for (let i = 0; i < CONFIG.PETS.length; i += 1) {
        if (CONFIG.PETS[i].id === id) {
            return CONFIG.PETS[i];
        }
    }
    return null;
}

function findCategory(id, type) {
    const list = type === 'income' ? CONFIG.INCOME_CATEGORIES : CONFIG.EXPENSE_CATEGORIES;
    for (let i = 0; i < list.length; i += 1) {
        if (list[i].id === id) {
            return list[i];
        }
    }
    return null;
}

function findDecor(id) {
    for (let i = 0; i < CONFIG.DECORATIONS.length; i += 1) {
        if (CONFIG.DECORATIONS[i].id === id) {
            return CONFIG.DECORATIONS[i];
        }
    }
    return null;
}

function getBudget(state, month) {
    const item = state.budgets[month];
    return {
        total: isObject(item) ? Math.max(0, round2(item.total)) : 0,
        categories: isObject(item) && isObject(item.categories) ? item.categories : {},
    };
}

function computeMonth(state, month) {
    const records = state.records.filter(function (record) {
        return D.monthKey(record.date) === month;
    });
    let income = 0;
    let expense = 0;
    const categoryMap = {};
    const dailyMap = {};
    const totalDays = D.daysInMonth(month);

    for (let day = 1; day <= totalDays; day += 1) {
        const label = D.pad(day);
        dailyMap[label] = { day: label, expense: 0, income: 0 };
    }

    records.forEach(function (record) {
        const amount = round2(record.amount);
        const day = D.dateKey(record.date).slice(8);
        if (record.type === 'income') {
            income = round2(income + amount);
            if (dailyMap[day]) {
                dailyMap[day].income = round2(dailyMap[day].income + amount);
            }
        } else {
            expense = round2(expense + amount);
            categoryMap[record.categoryId] = round2((categoryMap[record.categoryId] || 0) + amount);
            if (dailyMap[day]) {
                dailyMap[day].expense = round2(dailyMap[day].expense + amount);
            }
        }
    });

    // 必须按 1..N 显式生成有序数组：对象键会把 '10'~'31' 当整数索引排在
    // '01'~'09' 前面，直接用 Object.keys(dailyMap) 会让日期顺序错乱。
    // 当前月只统计到今天，未来日期尚未发生，不画进趋势里。
    const todayKey = D.dateKey(new Date());
    const isCurrentMonth = month === D.monthKey(new Date());
    const lastDay = isCurrentMonth ? Math.min(totalDays, Number(todayKey.slice(8, 10))) : totalDays;
    const daily = [];
    for (let day = 1; day <= lastDay; day += 1) {
        daily.push(dailyMap[D.pad(day)]);
    }

    const byCategory = Object.keys(categoryMap).map(function (id) {
        const category = findCategory(id, 'expense');
        const amount = round2(categoryMap[id]);
        return {
            id: id,
            name: category ? category.name : '其他支出',
            icon: category ? category.icon : '•',
            color: category ? category.color : '#90A4AE',
            amount: amount,
            amountText: D.formatMoney(amount),
            percent: expense > 0 ? Math.round((amount / expense) * 1000) / 10 : 0,
        };
    }).sort(function (left, right) {
        return right.amount - left.amount;
    });

    const budget = getBudget(state, month);
    const remaining = round2(budget.total - expense);
    const rate = budget.total > 0 ? Math.round((expense / budget.total) * 1000) / 10 : 0;

    return {
        month: month,
        income: round2(income),
        expense: round2(expense),
        balance: round2(income - expense),
        byCategory: byCategory,
        daily: daily,
        budget: budget,
        remaining: remaining,
        rate: rate,
        topCategory: byCategory.length > 0 ? byCategory[0] : null,
        recordCount: records.length,
    };
}

function getMonthReport(month) {
    const state = readState();
    const key = D.monthKey(month + '-01');
    const summary = computeMonth(state, key);
    const goalProgress = getGoalProgress(state);
    let suggestion = '这个月还没有足够的数据，先记下第一笔账吧。';

    if (summary.recordCount > 0) {
        if (summary.budget.total === 0) {
            suggestion = '还没有设置月度预算，去「我的 - 预算设置」定一个小目标吧。';
        } else if (summary.expense > summary.budget.total) {
            suggestion = '本月已超出预算 ' + D.formatMoney(Math.abs(summary.remaining)) + ' 元，接下来可以试试减少非必要开销。';
        } else if (summary.topCategory && summary.topCategory.percent > 40) {
            suggestion = summary.topCategory.name + '占了支出的 ' + summary.topCategory.percent + '%，下周可以为它设一个上限。';
        } else if (summary.rate <= 80 && summary.expense > 0) {
            suggestion = '预算守得很好，本月只用了 ' + summary.rate + '%，可以把结余的一部分存进储蓄目标。';
        } else {
            suggestion = '收支节奏平稳，继续保持每日记账，月底复盘会更清晰。';
        }
        if (goalProgress.percent >= 100) {
            suggestion += ' 储蓄目标已达成，记得给自己一个小奖励！';
        }
    }

    return {
        data: Object.assign({}, summary, {
            suggestion: suggestion,
            goalProgress: goalProgress,
            budgetRateText: summary.rate.toFixed(1) + '%',
        }),
        error: null,
    };
}

function getGoalProgress(state) {
    const goal = state.goal;
    const target = Math.max(0, round2(goal.targetAmount));
    const saved = Math.max(0, round2(goal.savedAmount));
    const percent = target > 0 ? Math.min(100, Math.round((saved / target) * 1000) / 10) : 0;
    return {
        name: goal.name || '家庭储蓄计划',
        target: target,
        saved: saved,
        remaining: round2(Math.max(0, target - saved)),
        percent: percent,
        percentText: percent.toFixed(1) + '%',
        deadlineMonth: goal.deadlineMonth || '',
        reached: target > 0 && saved >= target,
    };
}

function getLevelInfo(growth) {
    const level = Math.max(1, Math.floor(Number(growth.level) || 1));
    const exp = Math.max(0, Math.floor(Number(growth.exp) || 0));
    const expNeeded = 100 * level;
    let title = '见习管家';
    if (level >= 10) {
        title = '财富小当家';
    } else if (level >= 5) {
        title = '预算高手';
    } else if (level >= 2) {
        title = '记账学徒';
    }
    return {
        level: level,
        exp: exp,
        expNeeded: expNeeded,
        percent: Math.min(100, Math.round((exp / expNeeded) * 100)),
        title: title,
        stage: level >= 10 ? 2 : (level >= 5 ? 1 : 0),
    };
}

function getDecorList() {
    const state = readState();
    const level = getLevelInfo(state.growth).level;
    const owned = state.growth.unlockedDecorIds;
    const slots = state.growth.decorSlots;
    return CONFIG.DECORATIONS.map(function (item) {
        const acquired = item.price === 0 || owned.indexOf(item.id) !== -1;
        return {
            id: item.id,
            type: item.type,
            name: item.name,
            icon: item.icon,
            desc: item.desc,
            price: item.price,
            minLevel: item.minLevel,
            acquired: acquired,
            equipped: slots[item.type] === item.id,
            levelMet: level >= item.minLevel,
            lockText: level < item.minLevel ? 'Lv.' + item.minLevel + ' 解锁' : (acquired ? '已拥有' : item.price + ' 金币'),
        };
    });
}

function getPetState(state) {
    const growth = state.growth;
    const pet = findPet(growth.petId) || CONFIG.PETS[0];
    const levelInfo = getLevelInfo(growth);
    const slots = growth.decorSlots;
    const moodText = growth.mood === 'happy' ? '开心' : (growth.mood === 'rest' ? '休息中' : '平静');
    const moodIcon = growth.mood === 'happy' ? '😸' : (growth.mood === 'rest' ? '😴' : '🐾');
    return {
        id: pet.id,
        name: pet.name,
        species: pet.species,
        desc: pet.desc,
        emoji: pet.stages[levelInfo.stage] || pet.stages[0],
        stage: levelInfo.stage,
        stageName: ['幼年期', '成长期', '进化形态'][levelInfo.stage],
        mood: growth.mood,
        moodText: moodText,
        moodIcon: moodIcon,
        fullness: growth.fullness,
        level: levelInfo.level,
        title: levelInfo.title,
        exp: levelInfo.exp,
        expNeeded: levelInfo.expNeeded,
        expPercent: levelInfo.percent,
        growthNodes: growth.growthNodes || 0,
        coin: growth.coin,
        diamond: growth.diamond,
        streakDays: growth.streakDays,
        skinIcon: decorIcon(slots.skin),
        furnitureIcon: decorIcon(slots.furniture),
        wallIcon: decorIcon(slots.wall),
        ornamentIcon: decorIcon(slots.ornament),
    };
}

function decorIcon(id) {
    const decor = findDecor(id);
    return decor ? decor.icon : '';
}

function applyReward(growth, reward) {
    growth.coin = Math.max(0, Math.floor(growth.coin) + Math.floor(reward.coin || 0));
    growth.exp = Math.max(0, Math.floor(growth.exp) + Math.floor(reward.exp || 0));
    growth.diamond = Math.max(0, Math.floor(growth.diamond) + Math.floor(reward.diamond || 0));

    let levelUps = 0;
    let need = 100 * growth.level;
    while (growth.exp >= need && growth.level < 99) {
        growth.exp -= need;
        growth.level += 1;
        levelUps += 1;
        growth.coin += growth.level * 10;
        need = 100 * growth.level;
    }
    return levelUps;
}

function daysBetween(fromKey, toKey) {
    const from = fromKey.split('-');
    const to = toKey.split('-');
    const fromTime = Date.UTC(Number(from[0]), Number(from[1]) - 1, Number(from[2]));
    const toTime = Date.UTC(Number(to[0]), Number(to[1]) - 1, Number(to[2]));
    return Math.round((toTime - fromTime) / 86400000);
}

function isDuplicate(records, type, amount, categoryId, now) {
    for (let i = 0; i < records.length; i += 1) {
        const record = records[i];
        if (record.type === type
            && record.amount === amount
            && record.categoryId === categoryId
            && now - record.createdAt < 5 * 60 * 1000) {
            return true;
        }
    }
    return false;
}

function updateMood(state, month) {
    const summary = computeMonth(state, month);
    const rate = summary.rate;
    if (summary.budget.total > 0 && summary.expense > summary.budget.total) {
        state.growth.mood = 'rest';
    } else if (summary.budget.total > 0 && summary.expense <= summary.budget.total * 0.8 && summary.expense > 0) {
        state.growth.mood = 'happy';
    } else {
        state.growth.mood = 'normal';
    }
}

function checkAchievements(state) {
    const month = D.monthKey(new Date());
    const summary = computeMonth(state, month);
    const unlocked = [];
    CONFIG.ACHIEVEMENTS.forEach(function (item) {
        if (state.growth.rewardedAchievements.indexOf(item.id) !== -1) {
            return;
        }
        let reached = false;
        if (item.id === 'first_record') {
            reached = state.records.length >= 1;
        } else if (item.id === 'streak_7') {
            reached = state.growth.streakDays >= 7;
        } else if (item.id === 'streak_30') {
            reached = state.growth.streakDays >= 30;
        } else if (item.id === 'goal_done') {
            reached = getGoalProgress(state).reached;
        } else if (item.id === 'budget_saved') {
            reached = summary.budget.total > 0 && summary.expense > 0 && summary.expense <= summary.budget.total * 0.8;
        } else if (item.id === 'record_50') {
            reached = state.records.length >= 50;
        }
        if (reached) {
            state.growth.rewardedAchievements.push(item.id);
            applyReward(state.growth, { coin: item.coin, exp: item.exp });
            unlocked.push(item);
        }
    });
    return unlocked;
}

function getAchievements() {
    const state = readState();
    const month = D.monthKey(new Date());
    const summary = computeMonth(state, month);
    return CONFIG.ACHIEVEMENTS.map(function (item) {
        let reached = false;
        if (item.id === 'first_record') {
            reached = state.records.length >= 1;
        } else if (item.id === 'streak_7') {
            reached = state.growth.streakDays >= 7;
        } else if (item.id === 'streak_30') {
            reached = state.growth.streakDays >= 30;
        } else if (item.id === 'goal_done') {
            reached = getGoalProgress(state).reached;
        } else if (item.id === 'budget_saved') {
            reached = summary.budget.total > 0 && summary.expense > 0 && summary.expense <= summary.budget.total * 0.8;
        } else if (item.id === 'record_50') {
            reached = state.records.length >= 50;
        }
        return {
            id: item.id,
            name: item.name,
            desc: item.desc,
            icon: item.icon,
            coin: item.coin,
            exp: item.exp,
            reached: reached,
            unlocked: state.growth.rewardedAchievements.indexOf(item.id) !== -1,
        };
    });
}

function validateRecordInput(input) {
    const source = isObject(input) ? input : {};
    const amount = round2(source.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
        return { error: '请输入大于 0 的金额' };
    }
    if (amount > 999999) {
        return { error: '单笔金额不能超过 999999 元' };
    }
    if (String(source.amount).indexOf('.') !== -1 && String(source.amount).split('.')[1].length > 2) {
        return { error: '金额最多保留两位小数' };
    }
    const type = source.type === 'income' ? 'income' : 'expense';
    const categoryId = String(source.categoryId || '');
    if (!findCategory(categoryId, type)) {
        return { error: '请选择分类' };
    }
    return {
        data: {
            type: type,
            amount: amount,
            categoryId: categoryId,
            channel: String(source.channel || 'wechat'),
            date: typeof source.date === 'string' && source.date ? source.date : D.dateTimeKey(new Date()),
            note: String(source.note || '').slice(0, 30),
        },
        error: null,
    };
}

function addRecord(input) {
    const validated = validateRecordInput(input);
    if (validated.error) {
        return { data: null, error: { code: 'INVALID_INPUT', message: validated.error } };
    }
    const payload = validated.data;
    const state = readState();
    const now = Date.now();
    const month = D.monthKey(payload.date);
    const budget = getBudget(state, month);
    const before = computeMonth(state, month);
    const spentAfter = before.expense + (payload.type === 'expense' ? payload.amount : 0);
    const isBigExpense = payload.type === 'expense' && budget.total > 0 && payload.amount > budget.total * 0.3;
    const duplicate = isDuplicate(state.records, payload.type, payload.amount, payload.categoryId, now);

    const reward = { coin: 0, exp: 0 };
    if (!duplicate && !isBigExpense) {
        reward.coin = CONFIG.REWARDS[payload.type].coin;
        reward.exp = CONFIG.REWARDS[payload.type].exp;
    }

    const today = D.dateKey(now);
    const firstCheckin = state.growth.lastCheckinDate !== today;
    if (firstCheckin) {
        reward.coin += CONFIG.REWARDS.firstCheckin.coin;
        reward.exp += CONFIG.REWARDS.firstCheckin.exp;
        const previous = state.growth.lastCheckinDate;
        state.growth.streakDays = previous && daysBetween(previous, today) === 1
            ? state.growth.streakDays + 1
            : 1;
        state.growth.lastCheckinDate = today;
    }

    if (budget.total > 0) {
        const rate = spentAfter / budget.total;
        if (payload.type === 'expense') {
            state.growth.fullness = Math.min(100, Math.max(0, state.growth.fullness + (rate <= 1 ? 5 : -8)));
        } else {
            state.growth.fullness = Math.min(100, state.growth.fullness + 3);
        }
    }

    const record = {
        id: 'r-' + String(now) + '-' + Math.floor(Math.random() * 1000),
        type: payload.type,
        amount: payload.amount,
        categoryId: payload.categoryId,
        channel: payload.channel,
        memberId: 'me',
        date: payload.date,
        note: payload.note,
        createdAt: now,
        updatedAt: now,
        reward: reward,
    };
    state.records.push(record);
    const levelUps = applyReward(state.growth, reward);
    updateMood(state, month);
    const achievements = checkAchievements(state);
    const granted = grantTasks(state);
    const error = writeState(state);
    if (error) {
        return { data: null, error: error };
    }
    return {
        data: { record: record, reward: reward, levelUps: levelUps, achievements: achievements, tasks: granted },
        error: null,
    };
}

function updateRecord(id, patch) {
    const state = readState();
    let target = null;
    for (let i = 0; i < state.records.length; i += 1) {
        if (state.records[i].id === id) {
            target = state.records[i];
            break;
        }
    }
    if (!target) {
        return { data: null, error: { code: 'NOT_FOUND', message: '记录不存在或已被删除' } };
    }
    const source = isObject(patch) ? patch : {};
    if (Object.prototype.hasOwnProperty.call(source, 'amount')) {
        const amount = round2(source.amount);
        if (!(amount > 0) || amount > 999999) {
            return { data: null, error: { code: 'INVALID_INPUT', message: '金额不合法' } };
        }
        target.amount = amount;
    }
    if (source.type === 'expense' || source.type === 'income') {
        target.type = source.type;
    }
    if (source.categoryId && findCategory(source.categoryId, target.type)) {
        target.categoryId = source.categoryId;
    }
    if (source.channel) {
        target.channel = source.channel;
    }
    if (source.date) {
        target.date = String(source.date);
    }
    if (typeof source.note === 'string') {
        target.note = source.note.slice(0, 30);
    }
    target.updatedAt = Date.now();
    updateMood(state, D.monthKey(target.date));
    const achievements = checkAchievements(state);
    const error = writeState(state);
    if (error) {
        return { data: null, error: error };
    }
    return { data: { record: target, achievements: achievements }, error: null };
}

function deleteRecord(id) {
    const state = readState();
    const index = state.records.findIndex(function (item) { return item.id === id; });
    if (index === -1) {
        return { data: null, error: { code: 'NOT_FOUND', message: '记录不存在或已被删除' } };
    }
    const record = state.records[index];
    state.records.splice(index, 1);
    state.growth.coin = Math.max(0, state.growth.coin - (record.reward ? record.reward.coin || 0 : 0));
    state.growth.exp = Math.max(0, state.growth.exp - (record.reward ? record.reward.exp || 0 : 0));
    updateMood(state, D.monthKey(record.date));
    const error = writeState(state);
    if (error) {
        return { data: null, error: error };
    }
    return { data: { removed: true }, error: null };
}

function setBudget(month, total, categories) {
    const state = readState();
    const key = D.monthKey(month + '-01');
    const amount = Math.max(0, round2(total));
    const normalized = {};
    if (isObject(categories)) {
        Object.keys(categories).forEach(function (id) {
            const value = round2(categories[id]);
            if (value > 0) {
                normalized[id] = value;
            }
        });
    }
    state.budgets[key] = { total: amount, categories: normalized };
    updateMood(state, key);
    const error = writeState(state);
    return { data: state.budgets[key], error: error };
}

function setGoal(patch) {
    const state = readState();
    const source = isObject(patch) ? patch : {};
    const target = Math.max(0, round2(source.targetAmount));
    if (Object.prototype.hasOwnProperty.call(source, 'targetAmount') && target <= 0) {
        return { data: null, error: { code: 'INVALID_INPUT', message: '目标金额需大于 0' } };
    }
    if (typeof source.name === 'string' && source.name.trim()) {
        state.goal.name = source.name.trim().slice(0, 20);
    }
    if (Object.prototype.hasOwnProperty.call(source, 'targetAmount')) {
        state.goal.targetAmount = target;
        if (state.goal.savedAmount < target) {
            state.goal.rewarded = false;
        }
    }
    if (Object.prototype.hasOwnProperty.call(source, 'deadlineMonth')) {
        state.goal.deadlineMonth = String(source.deadlineMonth);
    }
    if (Object.prototype.hasOwnProperty.call(source, 'savedAmount')) {
        state.goal.savedAmount = Math.max(0, round2(source.savedAmount));
    }
    const error = writeState(state);
    return { data: getGoalProgress(state), error: error };
}

function saveToGoal(amount) {
    const value = round2(amount);
    if (!(value > 0) || value > 999999) {
        return { data: null, error: { code: 'INVALID_INPUT', message: '请输入有效的存入金额' } };
    }
    const state = readState();
    state.goal.savedAmount = round2(state.goal.savedAmount + value);
    const progress = getGoalProgress(state);
    const nodes = Math.floor(progress.percent / 10);
    let nodeReward = null;
    if (nodes > state.growth.growthNodes) {
        const count = nodes - state.growth.growthNodes;
        state.growth.growthNodes = nodes;
        nodeReward = { coin: count * 10, exp: count * 10 };
        applyReward(state.growth, nodeReward);
    }
    let goalReward = null;
    if (progress.reached && !state.goal.rewarded) {
        state.goal.rewarded = true;
        goalReward = { coin: CONFIG.REWARDS.monthlyGoal.coin, exp: CONFIG.REWARDS.monthlyGoal.exp };
        applyReward(state.growth, goalReward);
    }
    state.taskMarks['daily_save:' + D.dateKey(new Date())] = true;
    const achievements = checkAchievements(state);
    const tasks = grantTasks(state);
    const error = writeState(state);
    if (error) {
        return { data: null, error: error };
    }
    return {
        data: { goal: getGoalProgress(state), nodeReward: nodeReward, goalReward: goalReward, achievements: achievements, tasks: tasks },
        error: null,
    };
}

function taskPeriodKey(task) {
    const now = new Date();
    if (task.period === 'daily') {
        return D.dateKey(now);
    }
    if (task.period === 'weekly') {
        return D.weekRange(now).key;
    }
    return D.monthKey(now);
}

function getTasks() {
    return computeTasks(readState());
}

function computeTasks(state) {
    const now = new Date();
    const today = D.dateKey(now);
    const week = D.weekRange(now);
    const month = D.monthKey(now);
    const summary = computeMonth(state, month);
    const budget = getBudget(state, month);
    const progress = getGoalProgress(state);

    const todayRecords = state.records.filter(function (record) {
        return D.dateKey(record.date) === today;
    });
    const weekRecords = state.records.filter(function (record) {
        const key = D.dateKey(record.date);
        return key >= week.start && key <= week.end;
    });
    const sumCategory = function (records, categoryId) {
        return records.reduce(function (total, record) {
            return total + (record.type === 'expense' && record.categoryId === categoryId ? record.amount : 0);
        }, 0);
    };
    const weekFood = round2(sumCategory(weekRecords, 'food'));
    const weekShopping = round2(sumCategory(weekRecords, 'shopping'));
    const foodLimit = round2((budget.categories.food || 0) / 4);
    const shoppingLimit = round2((budget.categories.shopping || 0) / 4);

    const conditions = {
        daily_record: todayRecords.length > 0,
        daily_save: state.taskMarks['daily_save:' + today] === true,
        daily_view: state.taskMarks['daily_view:' + today] === true,
        weekly_food: foodLimit > 0 && weekFood <= foodLimit,
        weekly_shopping: shoppingLimit > 0 && weekShopping <= shoppingLimit,
        weekly_streak: state.growth.streakDays >= 3,
        monthly_budget: budget.total > 0 && summary.expense <= budget.total,
        monthly_goal: progress.reached,
        monthly_review: state.taskMarks['monthly_review:' + month] === true,
    };

    return CONFIG.TASK_DEFS.map(function (task) {
        const periodKey = taskPeriodKey(task);
        const key = task.id + ':' + periodKey;
        let progressText = '';
        if (task.id === 'weekly_food') {
            progressText = D.formatMoney(weekFood) + ' / ' + D.formatMoney(foodLimit) + ' 元';
        } else if (task.id === 'weekly_shopping') {
            progressText = D.formatMoney(weekShopping) + ' / ' + D.formatMoney(shoppingLimit) + ' 元';
        } else if (task.id === 'weekly_streak') {
            progressText = '连续 ' + state.growth.streakDays + ' 天';
        } else if (task.id === 'monthly_budget') {
            progressText = D.formatMoney(summary.expense) + ' / ' + D.formatMoney(budget.total) + ' 元';
        } else if (task.id === 'monthly_goal') {
            progressText = progress.percentText;
        }
        return {
            id: task.id,
            key: key,
            period: task.period,
            name: task.name,
            desc: task.desc,
            icon: task.icon,
            reward: task.reward,
            done: conditions[task.id] === true,
            claimed: state.growth.rewardedTasks[key] === true,
            progressText: progressText,
        };
    });
}

function grantTasks(state) {
    const tasks = computeTasks(state);
    const granted = [];
    tasks.forEach(function (task) {
        if (task.done && !task.claimed) {
            state.growth.rewardedTasks[task.key] = true;
            applyReward(state.growth, task.reward);
            granted.push(task);
        }
    });
    return granted;
}

function settleTasks() {
    const state = readState();
    const granted = grantTasks(state);
    if (granted.length > 0) {
        writeState(state);
    }
    return granted;
}

function markTaskDone(taskId) {
    const state = readState();
    const key = taskId + ':' + taskPeriodKey({ period: taskId.indexOf('daily_') === 0 ? 'daily' : 'monthly' });
    state.taskMarks[key] = true;
    const granted = grantTasks(state);
    const error = writeState(state);
    return { data: { granted: granted }, error: error };
}

function buyDecor(id) {
    const state = readState();
    const decor = findDecor(id);
    if (!decor) {
        return { data: null, error: { code: 'NOT_FOUND', message: '装扮不存在' } };
    }
    const level = getLevelInfo(state.growth).level;
    if (level < decor.minLevel) {
        return { data: null, error: { code: 'LEVEL_LIMIT', message: '需要达到 Lv.' + decor.minLevel } };
    }
    if (state.growth.unlockedDecorIds.indexOf(id) === -1) {
        if (state.growth.coin < decor.price) {
            return { data: null, error: { code: 'NOT_ENOUGH', message: '金币不足，还差 ' + (decor.price - state.growth.coin) + ' 枚' } };
        }
        state.growth.coin -= decor.price;
        state.growth.unlockedDecorIds.push(id);
    }
    state.growth.decorSlots[decor.type] = id;
    const error = writeState(state);
    return { data: { decor: decor }, error: error };
}

function equipDecor(id) {
    const state = readState();
    const decor = findDecor(id);
    if (!decor) {
        return { data: null, error: { code: 'NOT_FOUND', message: '装扮不存在' } };
    }
    const acquired = decor.price === 0 || state.growth.unlockedDecorIds.indexOf(id) !== -1;
    if (!acquired) {
        return { data: null, error: { code: 'NOT_ACQUIRED', message: '还没有拥有这件装扮' } };
    }
    state.growth.decorSlots[decor.type] = id;
    const error = writeState(state);
    return { data: { decor: decor }, error: error };
}

function setPet(petId) {
    const state = readState();
    if (!findPet(petId)) {
        return { data: null, error: { code: 'INVALID_INPUT', message: '请选择一只宠物' } };
    }
    state.growth.petId = petId;
    const error = writeState(state);
    return { data: { petId: petId }, error: error };
}

function finishOnboarding(options) {
    const state = readState();
    const source = isObject(options) ? options : {};
    const month = D.monthKey(new Date());
    state.onboarded = true;
    state.settings.familyName = String(source.familyName || '我的家庭').slice(0, 12);
    state.growth.petId = findPet(source.petId) ? source.petId : 'cat';
    state.budgets[month] = {
        total: Math.max(0, round2(source.totalBudget)),
        categories: isObject(source.categoryBudgets) ? source.categoryBudgets : {},
    };
    state.goal = {
        name: String(source.goalName || '家庭储蓄计划').slice(0, 20),
        targetAmount: Math.max(0, round2(source.targetAmount)),
        savedAmount: Math.max(0, round2(source.savedAmount)),
        deadlineMonth: String(source.deadlineMonth || ''),
        createdAt: Date.now(),
        rewarded: false,
    };
    const error = writeState(state);
    return { data: getHomeState(), error: error };
}

function setFamilyName(name) {
    const state = readState();
    const value = String(name || '').trim().slice(0, 12) || '我的家庭';
    state.settings.familyName = value;
    const error = writeState(state);
    return { data: { familyName: value }, error: error };
}

function acceptPrivacy() {
    const state = readState();
    state.settings.privacyAccepted = true;
    const error = writeState(state);
    return { data: state.settings, error: error };
}

function getRecordList(filters) {
    const state = readState();
    const options = isObject(filters) ? filters : {};
    let records = state.records.slice();
    if (options.month) {
        records = records.filter(function (record) { return D.monthKey(record.date) === options.month; });
    }
    if (options.type) {
        records = records.filter(function (record) { return record.type === options.type; });
    }
    if (options.categoryId) {
        records = records.filter(function (record) { return record.categoryId === options.categoryId; });
    }
    if (options.channel) {
        records = records.filter(function (record) { return record.channel === options.channel; });
    }
    records.sort(function (left, right) {
        if (left.date === right.date) {
            return right.createdAt - left.createdAt;
        }
        return left.date > right.date ? -1 : 1;
    });
    return records;
}

function getRecordDetail(id) {
    const state = readState();
    for (let i = 0; i < state.records.length; i += 1) {
        if (state.records[i].id === id) {
            return state.records[i];
        }
    }
    return null;
}

function getHomeState() {
    const state = readState();
    const month = D.monthKey(new Date());
    const summary = computeMonth(state, month);
    const todayExpense = state.records.reduce(function (total, record) {
        return total + (record.type === 'expense' && D.dateKey(record.date) === D.dateKey(new Date()) ? record.amount : 0);
    }, 0);
    const tasks = getTasks();
    const unclaimedCount = tasks.filter(function (task) { return task.done && !task.claimed; }).length;
    return {
        state: state,
        month: month,
        summary: summary,
        todayExpense: round2(todayExpense),
        todayExpenseText: D.formatMoney(todayExpense),
        pet: getPetState(state),
        goal: getGoalProgress(state),
        tasks: tasks,
        unclaimedCount: unclaimedCount,
        lastRecords: getRecordList({ month: month }).slice(0, 3).map(function (record) {
            const category = findCategory(record.categoryId, record.type);
            return {
                id: record.id,
                icon: category ? category.icon : '•',
                name: category ? category.name : '其他',
                note: record.note,
                typeText: record.type === 'expense' ? '-' : '+',
                amountText: D.formatMoney(record.amount),
                timeText: D.friendlyDate(record.date),
            };
        }),
    };
}

function exportBackup() {
    const state = readState();
    return {
        data: JSON.stringify({
            app: 'family-ledger-pet',
            version: STATE_VERSION,
            exportedAt: D.dateTimeKey(new Date()),
            state: state,
        }),
        error: null,
    };
}

function importBackup(text) {
    let payload = null;
    try {
        payload = JSON.parse(String(text || ''));
    } catch (error) {
        return { data: null, error: { code: 'INVALID_JSON', message: '备份文件格式不正确' } };
    }
    if (!isObject(payload) || !isObject(payload.state) || !Array.isArray(payload.state.records)) {
        return { data: null, error: { code: 'INVALID_BACKUP', message: '这不是有效的记账备份文件' } };
    }
    const state = normalize(payload.state);
    const error = writeState(state);
    return { data: { count: state.records.length }, error: error };
}

function resetAll() {
    try {
        wx.removeStorageSync(STORAGE_KEY);
        const state = defaultState();
        const error = writeState(state);
        return { data: state, error: error };
    } catch (error) {
        return { data: null, error: { code: 'STORAGE_ERROR', message: '清空失败，请稍后重试' } };
    }
}

module.exports = {
    STORAGE_KEY,
    getState,
    getMonthReport,
    getGoalProgress,
    getLevelInfo,
    getDecorList,
    getPetState,
    getAchievements,
    computeMonth,
    getBudget,
    addRecord,
    updateRecord,
    deleteRecord,
    setBudget,
    setGoal,
    saveToGoal,
    getTasks,
    settleTasks,
    markTaskDone,
    buyDecor,
    equipDecor,
    setPet,
    setFamilyName,
    finishOnboarding,
    acceptPrivacy,
    getRecordList,
    getRecordDetail,
    getHomeState,
    exportBackup,
    importBackup,
    resetAll,
};
