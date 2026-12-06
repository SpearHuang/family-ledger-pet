const store = require('../../utils/store');
const CONFIG = require('../../utils/config');
const D = require('../../utils/date');

Page({
    data: {
        isEdit: false,
        editingId: '',
        type: 'expense',
        amount: '',
        categories: [],
        categoryId: '',
        channels: CONFIG.CHANNELS,
        channel: 'wechat',
        date: '',
        time: '',
        note: '',
        formError: '',
        saving: false,
        showReward: false,
        reward: { coin: 0, exp: 0 },
        rewardTip: '',
        levelUps: 0,
        achievements: [],
        tasks: [],
    },

    onLoad(options) {
        const now = D.splitDateTime(new Date());
        const source = options || {};
        let type = source.type === 'income' ? 'income' : 'expense';
        const initial = {
            type: type,
            date: now.date,
            time: now.time,
            isEdit: false,
            editingId: '',
        };

        if (source.id) {
            const record = store.getRecordDetail(source.id);
            if (record) {
                type = record.type;
                initial.isEdit = true;
                initial.editingId = record.id;
                initial.amount = String(record.amount);
                initial.channel = record.channel;
                initial.note = record.note;
                const parts = D.splitDateTime(record.date);
                initial.date = parts.date;
                initial.time = parts.time;
            }
        }
        initial.type = type;
        this.setData(initial, function () {
            this.buildCategories(type, this.data.isEdit ? store.getRecordDetail(this.data.editingId).categoryId : '');
        });
    },

    buildCategories(type, selectedId) {
        const source = type === 'income' ? CONFIG.INCOME_CATEGORIES : CONFIG.EXPENSE_CATEGORIES;
        const categories = source.map(function (item) {
            return {
                id: item.id,
                name: item.name,
                icon: item.icon,
                color: item.color,
            };
        });
        const categoryId = selectedId && source.some(function (item) { return item.id === selectedId; })
            ? selectedId
            : categories[0].id;
        this.setData({ categories: categories, categoryId: categoryId });
    },

    switchType(event) {
        const type = event.currentTarget.dataset.type;
        if (type === this.data.type) {
            return;
        }
        this.setData({ type: type, formError: '' }, function () {
            this.buildCategories(type, '');
        });
    },

    onAmountInput(event) {
        this.setData({ amount: event.detail.value, formError: '' });
    },

    onNoteInput(event) {
        this.setData({ note: event.detail.value });
    },

    onDateChange(event) {
        this.setData({ date: event.detail.value });
    },

    onTimeChange(event) {
        this.setData({ time: event.detail.value });
    },

    chooseChannel(event) {
        this.setData({ channel: event.currentTarget.dataset.id });
    },

    chooseCategory(event) {
        this.setData({ categoryId: event.currentTarget.dataset.id });
    },

    save() {
        if (this.data.saving) {
            return;
        }
        const amount = Number(this.data.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
            this.setData({ formError: '请输入大于 0 的金额' });
            return;
        }
        if (String(this.data.amount).split('.')[1] && String(this.data.amount).split('.')[1].length > 2) {
            this.setData({ formError: '金额最多保留两位小数' });
            return;
        }
        const payload = {
            type: this.data.type,
            amount: amount,
            categoryId: this.data.categoryId,
            channel: this.data.channel,
            date: D.combineDateTime(this.data.date, this.data.time),
            note: this.data.note,
        };

        this.setData({ saving: true, formError: '' });
        const result = this.data.isEdit
            ? store.updateRecord(this.data.editingId, payload)
            : store.addRecord(payload);

        if (result.error) {
            this.setData({ saving: false, formError: result.error.message });
            return;
        }

        if (this.data.isEdit) {
            wx.showToast({ title: '已保存修改', icon: 'success' });
            setTimeout(function () { wx.navigateBack(); }, 600);
            return;
        }

        const reward = result.data.reward || { coin: 0, exp: 0 };
        const levelUps = result.data.levelUps || 0;
        const achievements = result.data.achievements || [];
        const tasks = result.data.tasks || [];
        let tip = '每一笔记录，都是给小伙伴的喂养。';
        if (reward.coin === 0) {
            tip = '这笔已记录。大额或重复记录不额外发放奖励。';
        } else if (levelUps > 0) {
            tip = '升级啦！宠物进化到新阶段。';
        }
        this.setData({
            saving: false,
            showReward: true,
            reward: reward,
            rewardTip: tip,
            levelUps: levelUps,
            achievements: achievements,
            tasks: tasks,
        });
    },

    closeReward() {
        this.setData({ showReward: false, amount: '', note: '' });
        wx.navigateBack();
    },

    keepRecording() {
        this.setData({ showReward: false, amount: '', note: '', formError: '' });
    },
});
