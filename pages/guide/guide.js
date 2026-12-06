const store = require('../../utils/store');
const CONFIG = require('../../utils/config');
const D = require('../../utils/date');

Page({
    data: {
        step: 0,
        stepTitles: ['欢迎来到记账猫咪', '设置月度预算', '定一个储蓄目标', '选一只记账宠物'],
        familyName: '我的家庭',
        totalBudget: '',
        foodBudget: '',
        shoppingBudget: '',
        groceryBudget: '',
        goalName: '家庭储蓄计划',
        targetAmount: '',
        deadlineMonth: '',
        deadlineDate: '',
        pets: [],
        petId: 'cat',
    },

    onLoad() {
        this.setData({
            pets: CONFIG.PETS.map(function (pet) {
                return { id: pet.id, name: pet.name, species: pet.species, emoji: pet.stages[0], desc: pet.desc };
            }),
        });
    },

    onFamilyInput(event) { this.setData({ familyName: event.detail.value }); },
    onTotalInput(event) { this.setData({ totalBudget: event.detail.value }); },
    onFoodInput(event) { this.setData({ foodBudget: event.detail.value }); },
    onShoppingInput(event) { this.setData({ shoppingBudget: event.detail.value }); },
    onGroceryInput(event) { this.setData({ groceryBudget: event.detail.value }); },
    onGoalNameInput(event) { this.setData({ goalName: event.detail.value }); },
    onTargetInput(event) { this.setData({ targetAmount: event.detail.value }); },

    onDeadlineChange(event) {
        this.setData({ deadlineMonth: String(event.detail.value).slice(0, 7) });
    },

    choosePet(event) {
        this.setData({ petId: event.currentTarget.dataset.id });
    },

    next() {
        const step = this.data.step;
        if (step === 2) {
            const target = Number(this.data.targetAmount);
            if (!Number.isFinite(target) || target <= 0) {
                wx.showToast({ title: '请填写大于 0 的目标金额', icon: 'none' });
                return;
            }
        }
        if (step < 3) {
            this.setData({ step: step + 1 });
            return;
        }
        this.finish();
    },

    prev() {
        if (this.data.step > 0) {
            this.setData({ step: this.data.step - 1 });
        }
    },

    finish() {
        const categoryBudgets = {};
        const food = Number(this.data.foodBudget);
        const shopping = Number(this.data.shoppingBudget);
        const grocery = Number(this.data.groceryBudget);
        if (Number.isFinite(food) && food > 0) { categoryBudgets.food = food; }
        if (Number.isFinite(shopping) && shopping > 0) { categoryBudgets.shopping = shopping; }
        if (Number.isFinite(grocery) && grocery > 0) { categoryBudgets.grocery = grocery; }

        const result = store.finishOnboarding({
            familyName: this.data.familyName,
            totalBudget: Number(this.data.totalBudget) || 0,
            categoryBudgets: categoryBudgets,
            goalName: this.data.goalName,
            targetAmount: Number(this.data.targetAmount),
            deadlineMonth: this.data.deadlineMonth,
            petId: this.data.petId,
        });
        if (result.error) {
            wx.showToast({ title: '设置保存失败，请重试', icon: 'none' });
            return;
        }
        wx.showToast({ title: '准备就绪，开始记账吧', icon: 'success' });
        const self = this;
        setTimeout(function () {
            wx.reLaunch({ url: '/pages/index/index' });
            self.setData({ step: 0 });
        }, 600);
    },

    goPrivacy() {
        wx.navigateTo({ url: '/pages/privacy/privacy' });
    },

    getToday() {
        return D.dateKey(new Date());
    },
});
