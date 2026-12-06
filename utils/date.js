// 日期与金额格式化工具（无浏览器 API 依赖）

function pad(value) {
    return value < 10 ? '0' + String(value) : String(value);
}

function toDate(value) {
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? new Date() : value;
    }
    if (typeof value === 'number') {
        return new Date(value);
    }
    if (typeof value === 'string' && value !== '') {
        const normalized = value.replace(/-/g, '/').replace('T', ' ');
        const parsed = new Date(normalized);
        if (!Number.isNaN(parsed.getTime())) {
            return parsed;
        }
    }
    return new Date();
}

function dateKey(value) {
    const date = toDate(value);
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

function monthKey(value) {
    const date = toDate(value);
    return date.getFullYear() + '-' + pad(date.getMonth() + 1);
}

function timeKey(value) {
    const date = toDate(value);
    return pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function dateTimeKey(value) {
    return dateKey(value) + ' ' + timeKey(value);
}

function splitDateTime(value) {
    const date = toDate(value);
    return { date: dateKey(date), time: timeKey(date) };
}

function combineDateTime(dateValue, timeValue) {
    const day = typeof dateValue === 'string' && dateValue ? dateValue : dateKey(new Date());
    const time = typeof timeValue === 'string' && timeValue ? timeValue : '12:00';
    return day + ' ' + time;
}

function daysInMonth(key) {
    const parts = String(key || monthKey(new Date())).split('-');
    const year = Number(parts[0]);
    const month = Number(parts[1]);
    if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
        return 30;
    }
    return new Date(year, month, 0).getDate();
}

function shiftMonth(key, offset) {
    const parts = String(key || monthKey(new Date())).split('-');
    const year = Number(parts[0]);
    const month = Number(parts[1]);
    const date = new Date(year, month - 1 + offset, 1);
    return monthKey(date);
}

function weekRange(value) {
    const date = toDate(value);
    const day = date.getDay() === 0 ? 7 : date.getDay();
    const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - day + 1);
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    return {
        start: dateKey(monday),
        end: dateKey(sunday),
        key: dateKey(monday),
    };
}

function formatMoney(value) {
    const number = Number(value) || 0;
    const negative = number < 0;
    const fixed = Math.abs(number).toFixed(2);
    const parts = fixed.split('.');
    const integer = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (negative ? '-' : '') + integer + '.' + parts[1];
}

function formatCompactMoney(value) {
    const number = Number(value) || 0;
    if (Math.abs(number) >= 10000) {
        return (number / 10000).toFixed(1) + '万';
    }
    return formatMoney(number);
}

function friendlyDate(value) {
    const input = String(value || '');
    const today = dateKey(new Date());
    const yesterday = dateKey(new Date(Date.now() - 24 * 60 * 60 * 1000));
    if (input.indexOf(today) === 0) {
        return '今天 ' + input.slice(11);
    }
    if (input.indexOf(yesterday) === 0) {
        return '昨天 ' + input.slice(11);
    }
    return input.slice(5);
}

module.exports = {
    pad,
    toDate,
    dateKey,
    monthKey,
    timeKey,
    dateTimeKey,
    splitDateTime,
    combineDateTime,
    daysInMonth,
    shiftMonth,
    weekRange,
    formatMoney,
    formatCompactMoney,
    friendlyDate,
};
