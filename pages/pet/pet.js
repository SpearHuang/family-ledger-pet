const store = require('../../utils/store');
const CONFIG = require('../../utils/config');

Page({
    data: {
        pet: {},
        tabs: [
            { id: 'skin', name: '宠物皮肤' },
            { id: 'furniture', name: '小屋家具' },
            { id: 'wall', name: '墙面装饰' },
            { id: 'ornament', name: '场景摆件' },
        ],
        activeType: 'skin',
        decors: [],
        slots: [],
    },

    onShow() {
        this.refresh();
    },

    refresh() {
        const pet = store.getPetState(store.getState());
        const all = store.getDecorList();
        const activeType = this.data.activeType;
        const slots = CONFIG.DECOR_SLOTS.map(function (slot) {
            let icon = '';
            let name = '未装扮';
            all.forEach(function (item) {
                if (item.type === slot.id && item.equipped) {
                    icon = item.icon;
                    name = item.name;
                }
            });
            return { id: slot.id, name: slot.name, icon: icon, display: icon ? icon + ' ' + name : name };
        });
        this.setData({
            pet: pet,
            slots: slots,
            decors: all.filter(function (item) { return item.type === activeType; }),
        });
    },

    switchTab(event) {
        this.setData({ activeType: event.currentTarget.dataset.type }, this.refresh);
    },

    tapDecor(event) {
        const id = event.currentTarget.dataset.id;
        const list = this.data.decors;
        let item = null;
        for (let i = 0; i < list.length; i += 1) {
            if (list[i].id === id) {
                item = list[i];
                break;
            }
        }
        if (!item) {
            return;
        }
        if (!item.levelMet) {
            wx.showToast({ title: '达到 Lv.' + item.minLevel + ' 后解锁', icon: 'none' });
            return;
        }
        const result = item.acquired ? store.equipDecor(id) : store.buyDecor(id);
        if (result.error) {
            wx.showToast({ title: result.error.message, icon: 'none' });
            return;
        }
        wx.showToast({ title: item.acquired ? '已装扮' : '兑换成功，已装扮', icon: 'success' });
        this.refresh();
    },

    goHome() {
        wx.switchTab({ url: '/pages/index/index' });
    },

    showGrowth() {
        const pet = this.data.pet;
        wx.showModal({
            title: '成长记录',
            content: '当前 Lv.' + pet.level + '（' + pet.title + '）\n成长节点：' + pet.growthNodes + ' 个\n连续记账：' + pet.streakDays + ' 天\n经验：' + pet.exp + '/' + pet.expNeeded,
            showCancel: false,
            confirmColor: '#22A06B',
        });
    },
});
