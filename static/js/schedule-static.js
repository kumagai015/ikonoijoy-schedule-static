/* 静的版。JSONを共通データ源として既存のカレンダー・詳細・一覧を描画する。 */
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
    let days = [];
    let daysByDate = new Map();
    let selectedDate;
    let loadState = 'loading';
    let loadMessage = '';
    let requestId = 0;
    let controller;
    let selectedCategory = '';
    const checkboxes = [...page.querySelectorAll('input[name="group"]')];
    const categoryFilter = page.querySelector('#category-filter');
    const storageKey = 'ikonoijoy.schedule.filters.v1';
    // 月を移動しても絞り込みを維持。保存を禁止したブラウザーでも動作する。
    try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey));
        if (saved && Array.isArray(saved.groups)) {
            checkboxes.forEach(input => { input.checked = saved.groups.includes(input.value); });
            if (typeof saved.category === 'string') selectedCategory = saved.category;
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
        const url = safeURL(event.url);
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
        page.querySelector('#selected-count').textContent = loadState === 'ready' && day.available ? `${events.length}件` : '—';
        selectedEmpty.hidden = events.length > 0;
        selectedEmpty.textContent = loadState !== 'ready' ? loadMessage
            : !day.available ? 'この日のスケジュールデータがありません。'
            : !enabledGroups.size ? '表示するグループを選択してください。'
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
        upcomingEmpty.textContent = loadState !== 'ready' ? loadMessage
            : !enabledGroups.size ? '表示するグループを選択してください。'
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
        page.querySelector('#month-count').textContent = loadState === 'ready' ? `${count}件の予定` : loadState === 'loading' ? '読み込み中' : 'データ未取得';
        const notice = page.querySelector('#filter-notice');
        notice.hidden = loadState !== 'ready' || count > 0;
        notice.textContent = !enabledGroups.size ? '表示するグループを選択してください。複数のグループを同時に表示できます。'
            : days.some(day => day.events.length) ? '選択中の条件に一致する予定はありません。'
            : days.every(day => day.available) ? 'この月の予定はありません。' : '一部の日のスケジュールデータがありません。';
        renderSelected();
        renderUpcoming();
        try {
            sessionStorage.setItem(storageKey, JSON.stringify({ groups: [...enabledGroups], category: selectedCategory }));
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
    categoryFilter.addEventListener('change', () => {
        selectedCategory = categoryFilter.value;
        applyFilters();
    });
    page.querySelector('#filter-reset').addEventListener('click', () => {
        checkboxes.forEach(input => { input.checked = true; });
        categoryFilter.value = '';
        selectedCategory = '';
        applyFilters();
    });
    function safeURL(value) {
        try {
            const url = new URL(value);
            return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
        } catch { return null; }
    }

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    // 欠落した日付は「予定なし」と扱わない。壊れた構造は月全体の取得失敗にする。
    function parseMonth(data, year, month) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid month');
        const result = new Map();
        const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();
        for (const [key, entry] of Object.entries(data)) {
            const day = Number(key);
            if (!Number.isInteger(day) || day < 1 || day > dayCount || !entry ||
                Number(entry.year) !== year || Number(entry.month) !== month || Number(entry.date) !== day ||
                !Array.isArray(entry.events) || result.has(day)) throw new Error('Invalid day');
            const events = entry.events.map(event => {
                if (!event || !Object.hasOwn(groups, event.group) ||
                    !['title', 'category', 'url'].every(key => typeof event[key] === 'string')) throw new Error('Invalid event');
                return { group: event.group, title: event.title, category: event.category, url: event.url };
            });
            result.set(day, events);
        }
        return result;
    }

    function renderCalendar(year, month, data = new Map()) {
        const grid = page.querySelector('.schedule-grid');
        grid.setAttribute('aria-label', `${year}年${month}月の日付別スケジュール`);
        const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
        const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const cells = [];
        days = [];
        for (let cell = 0; cell < Math.ceil((firstWeekday + dayCount) / 7) * 7; cell++) {
            const day = cell - firstWeekday + 1;
            if (day < 1 || day > dayCount) {
                const blank = element('li', 'schedule-blank');
                blank.setAttribute('aria-hidden', 'true');
                cells.push(blank);
                continue;
            }
            const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const card = element('li', `schedule-day${cell % 7 === 0 ? ' sunday' : cell % 7 === 6 ? ' saturday' : ''}`);
            card.dataset.date = date;
            const heading = element('h3', 'schedule-date');
            const button = element('button', 'schedule-date-button');
            button.type = 'button';
            button.setAttribute('aria-pressed', 'false');
            button.setAttribute('aria-controls', 'schedule-selected-content');
            button.setAttribute('aria-label', `${formatDate(date)}の予定を表示`);
            const time = element('time', '', day);
            time.dateTime = date;
            if (date === todayKey) {
                card.classList.add('is-today');
                time.setAttribute('aria-current', 'date');
            }
            const count = element('span', 'day-count');
            count.setAttribute('aria-hidden', 'true');
            button.append(time, count);
            heading.append(button);
            const list = element('ul', 'schedule-events');
            const events = (data.get(day) || []).map(event => {
                const item = element('li', 'schedule-event');
                const source = element('a', 'schedule-event-link');
                source.dataset.group = event.group;
                source.dataset.category = event.category;
                const url = safeURL(event.url);
                if (url) source.href = url;
                source.target = '_blank';
                source.rel = 'noopener noreferrer';
                source.title = `${groups[event.group]}・${event.category}：${event.title}`;
                source.setAttribute('aria-label', source.title);
                const mark = element('span', 'event-group-mark', { equal: '＝', not_equal: '≠', nearly_equal: '≒' }[event.group]);
                mark.setAttribute('aria-hidden', 'true');
                source.append(mark, element('span', 'event-title', event.title));
                item.append(source);
                list.append(item);
                return { ...event, source };
            });
            card.append(heading, list);
            cells.push(card);
            days.push({ card, date, events, available: data.has(day) });
        }
        grid.replaceChildren(...cells);
        daysByDate = new Map(days.map(day => [day.date, day]));
        selectedDate = daysByDate.has(todayKey) ? todayKey : days[0].date;
    }

    function updateCategories(data) {
        const categories = new Set([...data.values()].flat().map(event => event.category).filter(Boolean));
        // 選択カテゴリが移動先の月に存在しなくても条件を維持する。
        if (selectedCategory) categories.add(selectedCategory);
        categoryFilter.replaceChildren(new Option('すべてのカテゴリ', ''),
            ...[...categories].sort((a, b) => a.localeCompare(b, 'ja')).map(value => new Option(value, value)));
        categoryFilter.value = selectedCategory;
    }

    function monthURL(year, month) {
        const url = new URL('./index.html', location.href);
        url.searchParams.set('year', year);
        url.searchParams.set('month', month);
        return url;
    }

    async function loadMonth(year, month) {
        const id = ++requestId;
        controller?.abort();
        controller = new AbortController();
        const activeController = controller;
        loadState = 'loading';
        loadMessage = 'スケジュールを読み込んでいます。';
        const status = page.querySelector('#data-status');
        status.hidden = false;
        status.textContent = loadMessage;
        page.querySelector('.schedule-layout').setAttribute('aria-busy', 'true');
        page.dataset.year = year;
        page.dataset.month = month;
        const label = page.querySelector('#schedule-month');
        label.dateTime = `${year}-${String(month).padStart(2, '0')}`;
        label.replaceChildren(document.createTextNode(String(year)), element('span', '', '年'),
            document.createTextNode(' '), element('strong', '', String(month).padStart(2, '0')), element('span', '', '月'));
        page.querySelector('#upcoming-month-note').textContent = `${year}年${month}月の取得データから表示`;
        for (const [rel, offset] of [['prev', -1], ['next', 1]]) {
            const date = new Date(Date.UTC(year, month - 1 + offset, 1));
            const link = page.querySelector(`[rel="${rel}"]`);
            link.href = monthURL(date.getUTCFullYear(), date.getUTCMonth() + 1);
            link.setAttribute('aria-label', `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月へ`);
        }
        const currentLink = page.querySelector('.current-month');
        currentLink.removeAttribute('aria-current');
        if (year === Number(current.year) && month === Number(current.month)) currentLink.setAttribute('aria-current', 'page');
        renderCalendar(year, month);
        updateCategories(new Map());
        applyFilters();
        // 応答が返らない場合も読み込み中のままにしない。
        const timeout = setTimeout(() => activeController.abort(), 15000);
        try {
            const response = await fetch(`./data/${year}-${String(month).padStart(2, '0')}.json`, { signal: activeController.signal, cache: 'no-cache' });
            if (id !== requestId) return;
            if (response.status === 404) {
                loadState = 'missing';
                loadMessage = 'スケジュールデータがありません';
            } else {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const data = parseMonth(await response.json(), year, month);
                if (id !== requestId) return;
                if (!data.size) {
                    loadState = 'missing';
                    loadMessage = 'スケジュールデータがありません';
                } else {
                    loadState = 'ready';
                    renderCalendar(year, month, data);
                    updateCategories(data);
                    status.hidden = days.every(day => day.available);
                    loadMessage = '一部の日のスケジュールデータがありません。';
                }
            }
        } catch {
            if (id !== requestId) return;
            loadState = 'error';
            loadMessage = 'スケジュールデータを読み込めませんでした。通信環境とJSONファイルを確認して、再読み込みしてください。';
        } finally {
            clearTimeout(timeout);
            if (id === requestId) {
                status.textContent = loadMessage;
                page.querySelector('.schedule-layout').setAttribute('aria-busy', 'false');
                applyFilters();
            }
        }
    }

    function loadFromURL() {
        const params = new URL(location.href).searchParams;
        const year = Number(params.get('year'));
        const month = Number(params.get('month'));
        const valid = Number.isInteger(year) && year >= 100 && year <= 9999 && Number.isInteger(month) && month >= 1 && month <= 12;
        loadMonth(valid ? year : Number(current.year), valid ? month : Number(current.month));
    }
    for (const link of document.querySelectorAll('.schedule-month-nav a, .site-brand')) {
        link.addEventListener('click', event => {
            if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            history.pushState(null, '', link.href);
            loadFromURL();
        });
    }
    window.addEventListener('popstate', loadFromURL);
    loadFromURL();
})();
