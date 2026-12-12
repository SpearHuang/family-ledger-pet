// 家庭共享服务：封装自建服务 /api/family 调用，带失败降级。
// 已从 wx.cloud.callFunction 迁移到 utils/api.js，action 名、入参与返回结构
// （{success,data} / {success:false,error}）保持不变，页面零改动。

const api = require('./api');

function call(action, extra) {
    return api.family(action, extra);
}

function createFamily(name) {
    return call('createFamily', { name: name });
}

function joinFamily(inviteCode, name) {
    return call('joinFamily', { inviteCode: inviteCode, name: name });
}

function getMyFamily() {
    return call('getMyFamily');
}

function leaveFamily() {
    return call('leaveFamily');
}

function updateMyName(name) {
    return call('updateMyName', { name: name });
}

function addRecord(record) {
    return call('addRecord', record);
}

function deleteRecord(id) {
    return call('deleteRecord', { id: id });
}

function getRecords(memberId, limit) {
    return call('getRecords', { memberId: memberId || 'all', limit: limit || 300 });
}

module.exports = {
    call: call,
    createFamily: createFamily,
    joinFamily: joinFamily,
    getMyFamily: getMyFamily,
    leaveFamily: leaveFamily,
    updateMyName: updateMyName,
    addRecord: addRecord,
    deleteRecord: deleteRecord,
    getRecords: getRecords,
};
