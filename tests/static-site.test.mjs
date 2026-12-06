// 外部ライブラリ不要。node --test tests/static-site.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

// ブラウザー依存のDOM操作を小さなテスト用DOMで実行する。
class Node {
    constructor(tag = 'div', className = '', text = '') {
        this.tagName = tag; this.className = className; this._text = String(text);
        this.children = []; this.dataset = {}; this.attributes = {}; this.listeners = {};
        this.hidden = false; this.checked = true; this.value = '';
        this.classList = {
            add: name => this.classList.toggle(name, true),
            toggle: (name, on) => {
                const classes = new Set(this.className.split(' ').filter(Boolean));
                if (on) classes.add(name); else classes.delete(name);
                this.className = [...classes].join(' ');
            }
        };
    }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    set textContent(value) { this._text = String(value); this.children = []; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    removeAttribute(name) { delete this.attributes[name]; }
    append(...nodes) { for (const node of nodes) { node.parent = this; this.children.push(node); } }
    replaceChildren(...nodes) { this.children = []; this._text = ''; this.append(...nodes); }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    matches(selector) {
        if (selector.startsWith('.')) return this.className.split(' ').includes(selector.slice(1));
        if (selector.startsWith('#')) return this.id === selector.slice(1);
        if (selector === 'input[name="group"]') return this.tagName === 'input';
        const rel = selector.match(/^\[rel="(.+)"\]$/);
        if (rel) return this.rel === rel[1];
        return this.tagName === selector;
    }
    querySelectorAll(selector) {
        return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    closest(selector) { return this.matches(selector) ? this : this.parent?.closest(selector); }
    focus() { this.focused = true; }
}

const source = await fs.readFile(new URL('../static/js/schedule-static.js', import.meta.url), 'utf8');
const fixture = JSON.parse(await fs.readFile(new URL('../data/2026-12.json', import.meta.url), 'utf8'));
const fixtureCount = Object.values(fixture).reduce((count, day) => count + day.events.length, 0);
const root = new Node('main', 'schedule-page');
const ids = {};
for (const id of ['today-date', 'category-filter', 'schedule-selected-events', 'schedule-selected-empty',
    'schedule-upcoming-days', 'schedule-upcoming-empty', 'schedule-selected-date', 'selected-count',
    'month-count', 'filter-notice', 'filter-reset', 'data-status', 'schedule-month', 'upcoming-month-note']) {
    const node = new Node(); node.id = id; ids[id] = node; root.append(node);
}
for (const name of ['schedule-grid', 'schedule-layout']) root.append(new Node('div', name));
const nav = new Node('nav', 'schedule-month-nav'); root.append(nav);
for (const rel of ['prev', 'current', 'next']) {
    const node = new Node('a', `month-link${rel === 'current' ? ' current-month' : ''}`);
    node.rel = rel; node.href = 'http://localhost/repository/index.html'; nav.append(node);
}
const brand = new Node('a', 'site-brand'); brand.href = 'http://localhost/repository/index.html'; root.append(brand);
for (const group of ['equal', 'not_equal', 'nearly_equal']) {
    const node = new Node('input'); node.value = group; root.append(node);
}
const document = {
    querySelector: selector => selector === '.schedule-page' ? root : root.querySelector(selector),
    querySelectorAll: selector => selector.includes(',') ? [...nav.children, brand] : root.querySelectorAll(selector),
    createElement: tag => new Node(tag), createTextNode: text => new Node('#text', '', text)
};
let responseMode = 'fixture';
const requests = [];
const storage = new Map();
const location = { href: 'http://localhost/repository/index.html' };
const windowListeners = {};
class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : ['2026-12-04T15:30:00Z'])); }
}
const context = vm.createContext({
    document, location, Date: FixedDate, Intl, URL, AbortController, setTimeout, clearTimeout,
    Option: class extends Node { constructor(text, value) { super('option', '', text); this.value = value; } },
    sessionStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
    history: { pushState: (_, unused, url) => { location.href = String(url); } },
    window: { addEventListener: (name, callback) => { windowListeners[name] = callback; } },
    fetch: async url => {
        requests.push(url);
        if (responseMode === 'network') throw new Error('offline');
        let data = responseMode === 'fixture' ? fixture : responseMode;
        if (responseMode === 'fixture' && !url.endsWith('2026-12.json')) {
            try { data = JSON.parse(await fs.readFile(new URL('../' + url, import.meta.url), 'utf8')); }
            catch { return { ok: false, status: 404 }; }
        }
        return { ok: true, status: 200, json: async () => {
            if (responseMode === 'invalid-json') throw new SyntaxError('bad JSON');
            return data;
        } };
    }
});
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setTimeout(resolve, 2)); };
const click = async node => { node.listeners.click({ button: 0, preventDefault() {} }); await settle(); };
const goto = async (year, month) => { location.href = `http://localhost/repository/index.html?year=${year}&month=${month}`; windowListeners.popstate(); await settle(); };
vm.runInContext(source, context);
await settle();
assert.equal(root.dataset.year, 2026, '初期年月は日本時間（UTCでは前日）');
assert.equal(ids['today-date'].dateTime, '2026-12-05');
assert.equal(ids['month-count'].textContent, `${fixtureCount}件の予定`);
assert.equal(root.querySelectorAll('.schedule-day').length, 31);
assert.equal(root.querySelector('.is-selected').dataset.date, '2026-12-05');
assert.equal(ids['data-status'].hidden, true);
const grid = root.querySelector('.schedule-grid');
const secondDay = root.querySelectorAll('.schedule-day')[1];
grid.listeners.click({ target: secondDay });
assert.equal(ids['schedule-selected-date'].dateTime, '2026-12-02');
let prevented = false;
grid.listeners.keydown({ target: secondDay.querySelector('.schedule-date-button'), key: 'ArrowDown', preventDefault() { prevented = true; } });
assert.equal(prevented, true);
assert.equal(ids['schedule-selected-date'].dateTime, '2026-12-09');
assert.ok(root.querySelectorAll('.schedule-event-link').every(link => link.href.startsWith('https://')));
for (const panel of [ids['schedule-selected-events'], ids['schedule-upcoming-days']]) {
    const cards = panel.querySelectorAll('.detail-event');
    assert.ok(cards.length > 0);
    for (const card of cards) {
        assert.equal(card.tagName, 'a', 'カード全体がキーボードで操作できるリンク');
        assert.ok(card.href.startsWith('https://'));
        assert.equal(card.target, '_blank');
        assert.equal(card.rel, 'noopener noreferrer');
        assert.ok(card.querySelector('.detail-meta'));
        assert.ok(card.querySelector('.detail-title'));
        assert.equal(card.querySelector('.detail-external-icon').attributes['aria-hidden'], 'true');
        assert.equal(card.querySelectorAll('a').length, 0, 'リンクを入れ子にしない');
        assert.equal(card.querySelector('.detail-link'), null);
    }
}
assert.ok(ids['schedule-upcoming-days'].children.every(item => item.querySelector('time').dateTime > '2026-12-05'));
const inputs = root.querySelectorAll('input[name="group"]');
inputs[0].checked = false; inputs[0].listeners.change();
assert.ok(root.querySelectorAll('.schedule-event-link').filter(link => link.dataset.group === 'equal').every(link => link.parent.hidden));
ids['category-filter'].value = 'メディア'; ids['category-filter'].listeners.change();
await click(root.querySelector('[rel="next"]'));
assert.equal(root.dataset.year, 2027); assert.equal(root.dataset.month, 1);
assert.equal(inputs[0].checked, false); assert.equal(ids['category-filter'].value, 'メディア');
assert.ok(location.href.startsWith('http://localhost/repository/'));
assert.equal(ids['schedule-selected-empty'].textContent, 'この日の予定はありません。');
await click(root.querySelector('[rel="next"]'));
assert.equal(ids['data-status'].textContent, 'スケジュールデータがありません');
assert.equal(ids['schedule-selected-empty'].textContent, 'スケジュールデータがありません');
assert.equal(root.querySelectorAll('.schedule-day').length, 28);
await click(root.querySelector('[rel="prev"]'));
await click(root.querySelector('[rel="prev"]'));
assert.equal(root.dataset.year, 2026); assert.equal(root.dataset.month, 12);
await click(ids['filter-reset']);
assert.equal(ids['month-count'].textContent, `${fixtureCount}件の予定`);
await goto(2026, 11); assert.equal(ids['month-count'].textContent, '190件の予定');
for (const mode of ['network', 'invalid-json', []]) {
    responseMode = mode; await goto(2026, 12);
    assert.match(ids['data-status'].textContent, /読み込めませんでした/);
    assert.equal(root.querySelectorAll('.schedule-day').length, 31);
    assert.equal(ids['month-count'].textContent, 'データ未取得');
}
responseMode = {}; await goto(2026, 12);
assert.equal(ids['data-status'].textContent, 'スケジュールデータがありません');
await goto(2028, 2);
assert.equal(root.querySelectorAll('.schedule-day').length, 29, 'うるう年');
await goto(2026, 0);
assert.equal(root.dataset.month, 12, '無効な年月は今月へ戻す');
responseMode = Object.fromEntries(Array.from({ length: 31 }, (_, index) => [String(index + 1), {
    year: 2026, month: 12, date: String(index + 1), events: []
}]));
await goto(2026, 12);
assert.equal(ids['data-status'].hidden, true);
assert.equal(ids['month-count'].textContent, '0件の予定');
assert.equal(ids['schedule-selected-empty'].textContent, 'この日の予定はありません。');
responseMode = { '1': { year: 2026, month: 12, date: '1', events: [] } }; await goto(2026, 12);
assert.equal(ids['schedule-selected-empty'].textContent, 'この日のスケジュールデータがありません。');
assert.equal(ids['data-status'].hidden, false);
const attack = '<img src=x onerror=alert(1)>';
responseMode = { '1': { year: 2026, month: 12, date: '1', events: [{ group: 'equal', category: 'テスト', title: attack, url: 'javascript:alert(1)' }] } };
await goto(2026, 12);
const eventLink = root.querySelector('.schedule-event-link');
assert.equal(eventLink.textContent, '＝' + attack);
assert.equal(eventLink.href, undefined);
assert.equal(root.querySelectorAll('img').length, 0);
// 選択日と今後の予定で、URLの有無による挙動を揃える。
const cardEvents = ['', 'javascript:alert(1)', 'https://[', 'https://equal-love.jp/schedule/detail/12511'].map((url, index) => ({
    group: ['equal', 'not_equal', 'nearly_equal', 'equal'][index], category: 'テスト', title: `予定${index}`, url
}));
responseMode = Object.fromEntries([5, 6].map(day => [String(day), {
    year: 2026, month: 12, date: String(day), events: cardEvents
}]));
await goto(2026, 12);
for (const panel of [ids['schedule-selected-events'], ids['schedule-upcoming-days']]) {
    const cards = panel.querySelectorAll('.detail-event');
    assert.equal(cards.length, 4);
    cards.forEach((card, index) => {
        assert.equal(card.dataset.group, cardEvents[index].group);
        assert.equal(card.querySelector('.detail-title').textContent, cardEvents[index].title);
        assert.equal(card.tagName, index === 3 ? 'a' : 'div');
        assert.equal(card.href, index === 3 ? cardEvents[index].url : undefined);
        assert.equal(card.querySelectorAll('.detail-external-icon').length, index === 3 ? 1 : 0);
    });
}
responseMode = 'fixture'; await click(root.querySelector('.current-month'));
assert.equal(ids['month-count'].textContent, `${fixtureCount}件の予定`);
assert.ok(requests.every(url => url.startsWith('./data/')));
console.log('PASS: JST initial month, real JSON totals, filters, year rollover, history, missing/empty/partial data, network/JSON/schema errors, safe DOM/URLs, relative paths.');
