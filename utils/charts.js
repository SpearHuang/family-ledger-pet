// 轻量 Canvas 2D 图表：饼图、每日趋势折线、收支对比柱状
// 不引入第三方图表库，控制主包体积。

function getCanvas(page, selector) {
    return new Promise(function (resolve, reject) {
        wx.createSelectorQuery().select(selector).fields({ node: true, size: true }).exec(function (res) {
            const item = res && res[0];
            if (!item || !item.node) {
                reject(new Error('canvas 未就绪'));
                return;
            }
            const canvas = item.node;
            const ctx = canvas.getContext('2d');
            let ratio = 1;
            try {
                const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
                ratio = info.pixelRatio || 1;
            } catch (error) {
                ratio = 1;
            }
            canvas.width = item.width * ratio;
            canvas.height = item.height * ratio;
            ctx.scale(ratio, ratio);
            resolve({ ctx: ctx, width: item.width, height: item.height });
        });
    });
}

function roundRect(ctx, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

function drawPie(canvasInfo, data) {
    const ctx = canvasInfo.ctx;
    const width = canvasInfo.width;
    const height = canvasInfo.height;
    ctx.clearRect(0, 0, width, height);
    const list = Array.isArray(data) ? data.slice(0, 6) : [];
    const total = list.reduce(function (sum, item) { return sum + item.amount; }, 0);

    if (total <= 0) {
        ctx.fillStyle = '#b7bdc6';
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('暂无支出数据', width / 2, height / 2);
        return;
    }

    const cx = width * 0.29;
    const cy = height / 2;
    const radius = Math.min(width * 0.27, height * 0.42);
    let start = -Math.PI / 2;

    list.forEach(function (item) {
        const angle = (item.amount / total) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, start, start + angle);
        ctx.closePath();
        ctx.fillStyle = item.color || '#90A4AE';
        ctx.fill();
        start += angle;
    });

    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.58, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.fillStyle = '#1f2329';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('支出', cx, cy - 2);
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#8f959e';
    ctx.fillText('分类占比', cx, cy + 16);

    const legendX = width * 0.58;
    const lineHeight = Math.min(24, (height - 16) / Math.max(list.length, 1));
    list.forEach(function (item, index) {
        const y = 14 + index * lineHeight;
        ctx.beginPath();
        ctx.arc(legendX, y + 5, 4, 0, Math.PI * 2);
        ctx.fillStyle = item.color || '#90A4AE';
        ctx.fill();
        ctx.fillStyle = '#4e5969';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'left';
        const label = item.name.length > 5 ? item.name.slice(0, 5) : item.name;
        ctx.fillText(label + ' ' + item.percent + '%', legendX + 10, y + 9);
    });
}

function drawLine(canvasInfo, daily) {
    const ctx = canvasInfo.ctx;
    const width = canvasInfo.width;
    const height = canvasInfo.height;
    ctx.clearRect(0, 0, width, height);
    const list = Array.isArray(daily) ? daily : [];
    if (list.length === 0) {
        return;
    }
    const padLeft = 34;
    const padRight = 12;
    const padTop = 14;
    const padBottom = 22;
    const chartWidth = width - padLeft - padRight;
    const chartHeight = height - padTop - padBottom;
    const values = list.map(function (item) { return item.expense; });
    const maxValue = Math.max.apply(null, values.concat([1]));
    const hasExpense = values.some(function (value) { return value > 0; });

    if (!hasExpense) {
        ctx.fillStyle = '#b7bdc6';
        ctx.font = '13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('该月暂无支出数据', width / 2, height / 2);
        return;
    }

    ctx.strokeStyle = '#edf0f2';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#a5abb3';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 2; i += 1) {
        const y = padTop + (chartHeight / 2) * i;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(width - padRight, y);
        ctx.stroke();
        ctx.fillText(String(Math.round(maxValue * (1 - i / 2))), padLeft - 6, y + 3);
    }

    const step = list.length > 1 ? chartWidth / (list.length - 1) : 0;
    const points = list.map(function (item, index) {
        return {
            x: padLeft + step * index,
            y: padTop + chartHeight - (item.expense / maxValue) * chartHeight,
        };
    });

    ctx.beginPath();
    ctx.moveTo(points[0].x, padTop + chartHeight);
    points.forEach(function (point) { ctx.lineTo(point.x, point.y); });
    ctx.lineTo(points[points.length - 1].x, padTop + chartHeight);
    ctx.closePath();
    const gradient = ctx.createLinearGradient(0, padTop, 0, padTop + chartHeight);
    gradient.addColorStop(0, 'rgba(34, 160, 107, 0.24)');
    gradient.addColorStop(1, 'rgba(34, 160, 107, 0)');
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.beginPath();
    points.forEach(function (point, index) {
        if (index === 0) {
            ctx.moveTo(point.x, point.y);
        } else {
            ctx.lineTo(point.x, point.y);
        }
    });
    ctx.strokeStyle = '#22A06B';
    ctx.lineWidth = 2;
    ctx.stroke();

    const labelStep = list.length > 15 ? 5 : (list.length > 8 ? 3 : 1);
    ctx.textAlign = 'center';
    let lastLabelX = -100;
    list.forEach(function (item, index) {
        const dayNumber = Number(item.day);
        const atStep = (dayNumber - 1) % labelStep === 0;
        const isLast = index === list.length - 1;
        // 每次重设颜色：上一个点画圆点时会把 fillStyle 改成绿色
        if ((atStep || isLast) && points[index].x - lastLabelX >= 16) {
            ctx.fillStyle = '#a5abb3';
            ctx.fillText(String(dayNumber), points[index].x, height - 6);
            lastLabelX = points[index].x;
        }
        if (item.expense > 0) {
            ctx.beginPath();
            ctx.arc(points[index].x, points[index].y, 2.5, 0, Math.PI * 2);
            ctx.fillStyle = '#22A06B';
            ctx.fill();
        }
    });
}

function drawBar(canvasInfo, income, expense) {
    const ctx = canvasInfo.ctx;
    const width = canvasInfo.width;
    const height = canvasInfo.height;
    ctx.clearRect(0, 0, width, height);
    const maxValue = Math.max(income, expense, 1);
    const baseY = height - 26;
    const barWidth = Math.min(56, width / 5);
    const positions = [width * 0.32, width * 0.68];

    ctx.strokeStyle = '#edf0f2';
    ctx.beginPath();
    ctx.moveTo(12, baseY);
    ctx.lineTo(width - 12, baseY);
    ctx.stroke();

    [
        { value: income, color: '#22A06B', label: '收入' },
        { value: expense, color: '#FF8A65', label: '支出' },
    ].forEach(function (item, index) {
        const barHeight = Math.max(2, (item.value / maxValue) * (height - 52));
        const x = positions[index] - barWidth / 2;
        const y = baseY - barHeight;
        ctx.fillStyle = item.color;
        roundRect(ctx, x, y, barWidth, barHeight, 8);
        ctx.fill();
        ctx.fillStyle = '#4e5969';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(item.value >= 10000 ? (item.value / 10000).toFixed(1) + '万' : Math.round(item.value) + '', positions[index], y - 8);
        ctx.fillStyle = '#8f959e';
        ctx.font = '11px sans-serif';
        ctx.fillText(item.label, positions[index], height - 8);
    });
}

module.exports = {
    getCanvas,
    drawPie,
    drawLine,
    drawBar,
};
