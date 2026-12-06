// 家庭共享服务：封装 family 云函数调用，带失败降级（云不可用时返回明确错误）。

function call(action, extra) {
    return new Promise(function (resolve) {
        if (!wx.cloud) {
            resolve({ success: false, error: '当前环境不支持云开发' });
            return;
        }
        const data = Object.assign({ action: action }, extra || {});
        wx.cloud.callFunction({
            name: 'family',
            data: data,
            success: function (res) {
                const result = res && res.result;
                if (result && typeof result === 'object') {
                    resolve(result);
                } else {
                    resolve({ success: false, error: '云函数返回异常' });
                }
            },
            fail: function (err) {
                resolve({ success: false, error: (err && err.errMsg) || '云服务暂时不可用' });
            },
        });
    });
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
