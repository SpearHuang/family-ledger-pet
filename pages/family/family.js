const familyCloud = require('../../utils/family-cloud');

Page({
    data: {
        loading: true,
        family: null,
        createName: '',
        inviteCode: '',
        joinName: '',
    },

    onShow() {
        this.loadFamily();
    },

    loadFamily() {
        this.setData({ loading: true });
        familyCloud.getMyFamily().then((res) => {
            this.setData({
                loading: false,
                family: res.success ? (res.data.family || null) : null,
            });
            if (!res.success && res.error) {
                wx.showToast({ title: res.error, icon: 'none' });
            }
        });
    },

    onCreateNameInput(e) { this.setData({ createName: e.detail.value }); },
    onInviteInput(e) { this.setData({ inviteCode: e.detail.value }); },
    onJoinNameInput(e) { this.setData({ joinName: e.detail.value }); },

    createFamily() {
        const name = (this.data.createName || '').trim() || '我的家庭';
        wx.showLoading({ title: '创建中' });
        familyCloud.createFamily(name).then((res) => {
            wx.hideLoading();
            if (!res.success) {
                wx.showToast({ title: res.error || '创建失败', icon: 'none' });
                return;
            }
            this.setData({ family: res.data.family });
            wx.showToast({ title: '家庭创建成功', icon: 'success' });
        });
    },

    joinFamily() {
        const code = (this.data.inviteCode || '').trim().toUpperCase();
        const name = (this.data.joinName || '').trim();
        if (code.length !== 6) {
            wx.showToast({ title: '请输入 6 位邀请码', icon: 'none' });
            return;
        }
        if (!name) {
            wx.showToast({ title: '请填写你的昵称', icon: 'none' });
            return;
        }
        wx.showLoading({ title: '加入中' });
        familyCloud.joinFamily(code, name).then((res) => {
            wx.hideLoading();
            if (!res.success) {
                wx.showToast({ title: res.error || '加入失败', icon: 'none' });
                return;
            }
            this.setData({ family: res.data.family });
            wx.showToast({ title: '加入成功', icon: 'success' });
        });
    },

    copyInviteCode() {
        const code = this.data.family && this.data.family.inviteCode;
        if (!code) return;
        wx.setClipboardData({
            data: code,
            success: () => wx.showToast({ title: '邀请码已复制', icon: 'success' }),
        });
    },

    changeMyName() {
        const self = this;
        wx.showModal({
            title: '修改昵称',
            editable: true,
            placeholderText: '输入新昵称',
            success(res) {
                if (!res.confirm || !res.content || !res.content.trim()) return;
                wx.showLoading({ title: '保存中' });
                familyCloud.updateMyName(res.content.trim()).then((r) => {
                    wx.hideLoading();
                    if (!r.success) {
                        wx.showToast({ title: r.error || '修改失败', icon: 'none' });
                        return;
                    }
                    self.setData({ family: r.data.family });
                    wx.showToast({ title: '已修改', icon: 'success' });
                });
            },
        });
    },

    goFamilyRecord() {
        wx.navigateTo({ url: '/pages/family-record/family-record' });
    },

    leaveFamily() {
        wx.showModal({
            title: '退出家庭？',
            content: '退出后将无法查看家庭账本，你记的账目会保留在家庭中。若你是最后一位成员，家庭与账目将被解散删除。',
            confirmText: '确认退出',
            confirmColor: '#d4380d',
            success: (res) => {
                if (!res.confirm) return;
                wx.showLoading({ title: '处理中' });
                familyCloud.leaveFamily().then((r) => {
                    wx.hideLoading();
                    if (!r.success) {
                        wx.showToast({ title: r.error || '退出失败', icon: 'none' });
                        return;
                    }
                    this.setData({ family: null });
                    wx.showToast({ title: '已退出', icon: 'success' });
                });
            },
        });
    },
});
