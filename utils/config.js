// 全局静态配置：分类、渠道、宠物、装扮、任务与数值奖励
// 所有配置都是纯数据，不依赖 wx API，便于页面与数据层共用。

const EXPENSE_CATEGORIES = [
    { id: 'food', name: '餐饮美食', icon: '🍜', color: '#FF8A65' },
    { id: 'grocery', name: '生鲜超市', icon: '🛒', color: '#66BB6A' },
    { id: 'transport', name: '交通出行', icon: '🚌', color: '#42A5F5' },
    { id: 'housing', name: '居家水电', icon: '🏠', color: '#8D6E63' },
    { id: 'daily', name: '日用百货', icon: '🧺', color: '#AB47BC' },
    { id: 'shopping', name: '服饰购物', icon: '👕', color: '#EC407A' },
    { id: 'entertainment', name: '娱乐休闲', icon: '🎮', color: '#5C6BC0' },
    { id: 'children', name: '育儿教育', icon: '📚', color: '#26A69A' },
    { id: 'medical', name: '医疗健康', icon: '💊', color: '#EF5350' },
    { id: 'communication', name: '通讯网络', icon: '📶', color: '#29B6F6' },
    { id: 'pet', name: '宠物开销', icon: '🐾', color: '#FFA726' },
    { id: 'other_expense', name: '其他支出', icon: '•', color: '#90A4AE' },
];

const INCOME_CATEGORIES = [
    { id: 'salary', name: '工资薪酬', icon: '💰', color: '#43A047' },
    { id: 'bonus', name: '奖金补贴', icon: '🎁', color: '#FFB300' },
    { id: 'investment', name: '理财收益', icon: '📈', color: '#00ACC1' },
    { id: 'redpacket', name: '红包礼金', icon: '🧧', color: '#E53935' },
    { id: 'other_income', name: '其他收入', icon: '•', color: '#90A4AE' },
];

// 有 brand 的渠道渲染为品牌色徽章图标；其余保持 emoji。
// 不用官方 logo 图片：零资源开销、不增加主包体积，也规避商标使用风险。
const CHANNELS = [
    { id: 'wechat', name: '微信', icon: '💬' },
    { id: 'alipay', name: '支付宝', icon: '支', brand: '#1677FF', brandIcon: '支' },
    { id: 'unionpay', name: '云闪付', icon: '云', brand: '#E1251B', brandIcon: '云' },
    { id: 'douyin', name: '抖音支付', icon: '♪', brand: '#161823', brandIcon: '♪' },
    { id: 'cash', name: '现金', icon: '💵' },
    { id: 'bank', name: '银行卡', icon: '💳' },
    { id: 'other', name: '其他', icon: '•' },
];

const MEMBERS = [
    { id: 'me', name: '我', avatar: '😊' },
];

const PETS = [
    { id: 'cat', name: '团团', species: '小猫', stages: ['🐱', '🐈', '🦁'], desc: '爱记账的猫咪，最喜欢守住预算的一天。' },
    { id: 'dog', name: '旺财', species: '小狗', stages: ['🐶', '🐕', '🐺'], desc: '热情的记账伙伴，每天陪你打卡。' },
    { id: 'rabbit', name: '小白', species: '兔子', stages: ['🐰', '🐇', '🐇'], desc: '细心的储蓄小能手，积少成多。' },
    { id: 'panda', name: '圆圆', species: '熊猫', stages: ['🐼', '🐼', '🐼'], desc: '稳重的家庭守护者，最爱分类预算。' },
];

const DECORATIONS = [
    // 宠物皮肤
    { id: 'skin_bow', type: 'skin', name: '红色蝴蝶结', icon: '🎀', price: 0, minLevel: 1, desc: '新手礼包赠送' },
    { id: 'skin_scarf', type: 'skin', name: '暖围巾', icon: '🧣', price: 60, minLevel: 2, desc: '冬天的温暖' },
    { id: 'skin_hat', type: 'skin', name: '小黄帽', icon: '🎩', price: 120, minLevel: 5, desc: '出行必备' },
    { id: 'skin_crown', type: 'skin', name: '储蓄王冠', icon: '👑', price: 300, minLevel: 10, desc: '储蓄达人的象征' },
    // 小屋家具
    { id: 'furniture_bed', type: 'furniture', name: '软绵小床', icon: '🛏️', price: 0, minLevel: 1, desc: '新手礼包赠送' },
    { id: 'furniture_book', type: 'furniture', name: '小书架', icon: '📖', price: 80, minLevel: 3, desc: '知识就是财富' },
    { id: 'furniture_tv', type: 'furniture', name: '小电视', icon: '📺', price: 150, minLevel: 6, desc: '记账间隙休息一下' },
    { id: 'furniture_bank', type: 'furniture', name: '储蓄罐', icon: '🏦', price: 260, minLevel: 9, desc: '存钱罐永远不嫌小' },
    // 墙面装饰
    { id: 'wall_photo', type: 'wall', name: '家庭合照', icon: '🖼️', price: 0, minLevel: 1, desc: '新手礼包赠送' },
    { id: 'wall_plant', type: 'wall', name: '绿植挂画', icon: '🌿', price: 90, minLevel: 4, desc: '让小屋呼吸' },
    { id: 'wall_star', type: 'wall', name: '星光挂饰', icon: '⭐', price: 200, minLevel: 8, desc: '每次打卡都更亮' },
    // 场景摆件
    { id: 'ornament_ball', type: 'ornament', name: '毛线球', icon: '🧶', price: 0, minLevel: 1, desc: '新手礼包赠送' },
    { id: 'ornament_lamp', type: 'ornament', name: '落地灯', icon: '💡', price: 70, minLevel: 2, desc: '温暖的记账夜' },
    { id: 'ornament_cake', type: 'ornament', name: '庆祝蛋糕', icon: '🎂', price: 180, minLevel: 7, desc: '预算达成时摆出来' },
];

const DECOR_SLOTS = [
    { id: 'skin', name: '宠物皮肤' },
    { id: 'furniture', name: '小屋家具' },
    { id: 'wall', name: '墙面装饰' },
    { id: 'ornament', name: '场景摆件' },
];

const ACHIEVEMENTS = [
    { id: 'first_record', name: '记账新手', desc: '完成第一笔记账', icon: '📝', coin: 50, exp: 30 },
    { id: 'streak_7', name: '七日坚持', desc: '连续记账 7 天', icon: '🔥', coin: 100, exp: 60 },
    { id: 'streak_30', name: '月度达人', desc: '连续记账 30 天', icon: '🏆', coin: 150, exp: 80 },
    { id: 'goal_done', name: '储蓄达成', desc: '完成一个储蓄目标', icon: '🐷', coin: 150, exp: 80 },
    { id: 'budget_saved', name: '精打细算', desc: '月度支出低于预算 80%', icon: '💚', coin: 100, exp: 60 },
    { id: 'record_50', name: '账本管家', desc: '累计记录 50 笔账目', icon: '📒', coin: 120, exp: 70 },
];

const REWARDS = {
    expense: { coin: 10, exp: 8 },
    income: { coin: 15, exp: 10 },
    firstCheckin: { coin: 20, exp: 12 },
    weeklyTask: { coin: 80, exp: 50 },
    monthlyGoal: { coin: 200, exp: 120 },
    dailyTask: { coin: 15, exp: 10 },
    achievement: { coin: 0, exp: 0 },
};

const TASK_DEFS = [
    { id: 'daily_record', period: 'daily', name: '今日记一笔', desc: '记录今天的任意一笔收支', icon: '✏️', reward: { coin: 15, exp: 10 } },
    { id: 'daily_save', period: 'daily', name: '存一点钱', desc: '向储蓄目标存入任意金额', icon: '🐷', reward: { coin: 15, exp: 10 } },
    { id: 'daily_view', period: 'daily', name: '看看今日开销', desc: '查看一次今日开销明细', icon: '👀', reward: { coin: 10, exp: 5 } },
    { id: 'weekly_food', period: 'weekly', name: '餐饮不超周预算', desc: '本周餐饮支出不超过周餐饮预算', icon: '🍜', reward: REWARDS.weeklyTask },
    { id: 'weekly_shopping', period: 'weekly', name: '购物克制打卡', desc: '本周购物支出不超过分类周预算', icon: '🛍️', reward: REWARDS.weeklyTask },
    { id: 'weekly_streak', period: 'weekly', name: '连续记账三天', desc: '连续记账天数达到 3 天', icon: '📅', reward: REWARDS.weeklyTask },
    { id: 'monthly_budget', period: 'monthly', name: '月度预算达成', desc: '本月总支出不超过预算', icon: '🎯', reward: REWARDS.monthlyGoal },
    { id: 'monthly_goal', period: 'monthly', name: '储蓄目标达成', desc: '储蓄目标完成度达到 100%', icon: '🏦', reward: REWARDS.monthlyGoal },
    { id: 'monthly_review', period: 'monthly', name: '完成分类复盘', desc: '查看一次月度报告', icon: '📊', reward: REWARDS.monthlyGoal },
];

const APP_NAME = '记账猫咪';

module.exports = {
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    CHANNELS,
    MEMBERS,
    PETS,
    DECORATIONS,
    DECOR_SLOTS,
    ACHIEVEMENTS,
    REWARDS,
    TASK_DEFS,
    APP_NAME,
};
