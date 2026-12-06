/* 取得済みの辞書データを描画したカレンダーを、すべての表示の共通データ源にする。 */
(() => {
    'use strict';
    const page = document.querySelector('.schedule-page');
    if (!page) return;
    const groups = { equal: '＝LOVE', not_equal: '≠ME', nearly_equal: '≒JOY' };
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric'
    }).formatToParts(new Date());
    const current = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    const todayKey = `${current.year}-${current.month.padStart(2, '0')}-${current.day.padStart(2, '0')}`;
    const dateFormatter = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'UTC', month: 'long', day: 'numeric', weekday: 'short'
    });
    const formatDate = date => dateFormatter.format(new Date(`${date}T00:00:00Z`));
    const todayLabel = page.querySelector('#today-date');
    todayLabel.dateTime = todayKey;
    todayLabel.textContent = formatDate(todayKey);
    // サーバーや閲覧端末のタイムゾーンにかかわらず「今月」を日本時間に揃える。
    for (const link of document.querySelectorAll('.current-month, .site-brand')) {
        const url = new URL(link.href);
        url.searchParams.set('year', current.year);
        url.searchParams.set('month', current.month);
        link.href = url.href;
    }
    if (Number(page.dataset.year) === Number(current.year) && Number(page.dataset.month) === Number(current.month)) {
        page.querySelector('.current-month').setAttribute('aria-current', 'page');
    }
    const days = [...page.querySelectorAll('.schedule-day')].map(card => ({
        card, date: card.dataset.date,
        events: [...card.querySelectorAll('.schedule-event-link')].map(source => ({
            source, group: source.dataset.group, category: source.dataset.category,
            title: source.querySelector('.event-title').textContent, url: source.getAttribute('href')
        }))
    }));
    const daysByDate = new Map(days.map(day => [day.date, day]));
    const today = daysByDate.get(todayKey);
    if (today) {
        today.card.classList.add('is-today');
        today.card.querySelector('time').setAttribute('aria-current', 'date');
    }
    let selectedDate = today ? todayKey : days[0]?.date;
    const checkboxes = [...page.querySelectorAll('input[name="group"]')];
    const categoryFilter = page.querySelector('#category-filter');
    const storageKey = 'ikonoijoy.schedule.filters.v1';
    // 月を移動しても絞り込みを維持。保存を禁止したブラウザーでも動作する。
    try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey));
        if (saved && Array.isArray(saved.groups)) {
            checkboxes.forEach(input => { input.checked = saved.groups.includes(input.value); });
            if ([...categoryFilter.options].some(option => option.value === saved.category)) {
                categoryFilter.value = saved.category;
            }
        }
    } catch { /* 保存できない環境では初期値を使う。 */ }
    let enabledGroups = new Set();
    const visible = event => enabledGroups.has(event.group) && (!categoryFilter.value || event.category === categoryFilter.value);
    const selectedEvents = page.querySelector('#schedule-selected-events');
    const selectedEmpty = page.querySelector('#schedule-selected-empty');
    const upcomingList = page.querySelector('#schedule-upcoming-days');
    const upcomingEmpty = page.querySelector('#schedule-upcoming-empty');

    function createEventItem(event) {
        const item = document.createElement('li');
        item.className = 'detail-event-item';
        // URLがない場合や不正な場合は、リンクを持たないカードにする。
        let url;
        try {
            if (typeof event.url === 'string' && event.url.trim()) {
                const candidate = new URL(event.url, location.href);
                if (['https:', 'http:'].includes(candidate.protocol)) url = candidate.href;
            }
        } catch { /* 不正なURLはリンクにしない。 */ }
        const card = document.createElement(url ? 'a' : 'div');
        card.className = 'detail-event';
        card.dataset.group = event.group;
        const meta = document.createElement('div');
        meta.className = 'detail-meta';
        const group = document.createElement('span');
        group.className = 'detail-group';
        group.textContent = groups[event.group] || 'グループ未設定';
        const category = document.createElement('span');
        category.className = 'detail-category';
        category.textContent = event.category || '未分類';
        const title = document.createElement('h3');
        title.className = 'detail-title';
        title.textContent = event.title;
        meta.append(group, category);
        card.append(meta, title);
        if (url) {
            card.href = url;
            card.target = '_blank';
            card.rel = 'noopener noreferrer';
            const icon = document.createElement('span');
            icon.className = 'detail-external-icon';
            icon.setAttribute('aria-hidden', 'true');
            const hint = document.createElement('span');
            hint.className = 'sr-only';
            hint.textContent = '（公式サイト・新しいタブで開きます）';
            card.append(icon, hint);
        }
        item.append(card);
        return item;
    }

    function renderSelected() {
        const day = daysByDate.get(selectedDate);
        if (!day) return;
        const label = page.querySelector('#schedule-selected-date');
        label.dateTime = selectedDate;
        label.textContent = formatDate(selectedDate);
        const events = day.events.filter(visible);
        selectedEvents.replaceChildren(...events.map(createEventItem));
        page.querySelector('#selected-count').textContent = `${events.length}件`;
        selectedEmpty.hidden = events.length > 0;
        selectedEmpty.textContent = !enabledGroups.size ? '表示するグループを選択してください。'
            : day.events.length ? '選択中の条件に一致する予定はありません。'
            : 'この日の予定はありません。';
        selectedEvents.hidden = !events.length;
        for (const entry of days) {
            const selected = entry.date === selectedDate;
            entry.card.classList.toggle('is-selected', selected);
            entry.card.querySelector('.schedule-date-button').setAttribute('aria-pressed', String(selected));
        }
    }

    function selectDate(date) {
        if (!daysByDate.has(date)) return;
        selectedDate = date;
        renderSelected();
    }

    function renderUpcoming() {
        const items = [];
        for (const day of days) {
            const events = day.events.filter(visible);
            if (day.date <= todayKey || !events.length) continue;
            const item = document.createElement('li');
            const heading = document.createElement('h3');
            heading.className = 'upcoming-date';
            const button = document.createElement('button');
            button.type = 'button';
            button.setAttribute('aria-controls', 'schedule-selected-content');
            const time = document.createElement('time');
            time.dateTime = day.date;
            time.textContent = formatDate(day.date);
            button.append(time);
            button.addEventListener('click', () => selectDate(day.date));
            heading.append(button);
            const eventsList = document.createElement('ul');
            eventsList.className = 'schedule-detail-events';
            eventsList.append(...events.map(createEventItem));
            item.append(heading, eventsList);
            items.push(item);
        }
        upcomingList.replaceChildren(...items);
        upcomingList.hidden = !items.length;
        upcomingEmpty.hidden = items.length > 0;
        upcomingEmpty.textContent = !enabledGroups.size ? '表示するグループを選択してください。'
            : '選択中の条件では、この月に今日より後の予定はありません。';
    }

    function applyFilters() {
        enabledGroups = new Set(checkboxes.filter(input => input.checked).map(input => input.value));
        let count = 0;
        for (const day of days) {
            let dayCount = 0;
            for (const event of day.events) {
                const show = visible(event);
                event.source.closest('.schedule-event').hidden = !show;
                if (show) dayCount++;
            }
            count += dayCount;
            day.card.querySelector('.day-count').textContent = dayCount ? `${dayCount}件` : '';
        }
        page.querySelector('#month-count').textContent = `${count}件の予定`;
        const notice = page.querySelector('#filter-notice');
        notice.hidden = count > 0;
        notice.textContent = !enabledGroups.size ? '表示するグループを選択してください。複数のグループを同時に表示できます。'
            : days.some(day => day.events.length) ? '選択中の条件に一致する予定はありません。'
            : 'この月のスケジュール情報はまだありません。';
        renderSelected();
        renderUpcoming();
        try {
            sessionStorage.setItem(storageKey, JSON.stringify({ groups: [...enabledGroups], category: categoryFilter.value }));
        } catch { /* 保存不可でもフィルターは使える。 */ }
    }

    page.querySelector('.schedule-grid').addEventListener('click', event => {
        const card = event.target.closest('.schedule-day');
        if (!card) return;
        // 通常クリックでは詳細パネルへ。修飾キー付きの公式リンク操作は維持する。
        if (event.target.closest('.schedule-event-link')) {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
        }
        selectDate(card.dataset.date);
    });
    page.querySelector('.schedule-grid').addEventListener('keydown', event => {
        if (!event.target.matches('.schedule-date-button')) return;
        const index = days.findIndex(day => day.date === event.target.closest('.schedule-day').dataset.date);
        const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
        if (!(event.key in offsets)) return;
        event.preventDefault();
        const next = days[index + offsets[event.key]];
        if (next) {
            selectDate(next.date);
            next.card.querySelector('.schedule-date-button').focus();
        }
    });
    checkboxes.forEach(input => input.addEventListener('change', applyFilters));
    categoryFilter.addEventListener('change', applyFilters);
    page.querySelector('#filter-reset').addEventListener('click', () => {
        checkboxes.forEach(input => { input.checked = true; });
        categoryFilter.value = '';
        applyFilters();
    });
    applyFilters();
})();
