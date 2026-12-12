/*
 * Copyright 2026 Adobe. All rights reserved.
 * This file is licensed to you under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy
 * of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under
 * the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
 * OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */

import { expect, waitUntil, aTimeout } from '@open-wc/testing';
import { render } from 'lit';
import sinon from 'sinon';
import chromeMock from '../../mocks/chrome.js';
import { JSONView } from '../../../src/extension/views/json/json.js';

window.chrome = chromeMock;

const PREVIEW_URL = 'https://main--site--org.aem.page/data.json';
const LIVE_URL = 'https://main--site--org.aem.live/data.json';

const DICTIONARY = Object.fromEntries(Object.entries({
  json_results_stat: '$1 of $2',
  show_all: 'Show all',
  show_diff: 'Show diff',
  no_results: 'No results',
  no_diffs: 'No differences',
  no_data: 'No data',
  column_name_url: 'Adresse',
}).map(([key, message]) => [key, { message }]));

const sheet = (data, extra = {}) => ({
  ':type': 'sheet', total: data.length, data, ...extra,
});

const multiSheet = (sheets) => ({
  ...sheets, ':names': Object.keys(sheets), ':type': 'multi-sheet',
});

const reply = (body, status = 200) => () => new Response(
  typeof body === 'string' ? body : JSON.stringify(body),
  { status },
);

describe('JSON view', () => {
  const testPage = window.location.href;
  let view;
  let postMessage;
  let fetchStub;

  const $ = (selector) => view.shadowRoot.querySelector(selector);
  const $$ = (selector) => [...view.shadowRoot.querySelectorAll(selector)];
  const column = (index) => $$('sp-table-row')
    .map((row) => row.querySelectorAll('sp-table-cell')[index].textContent.trim());
  const closed = () => postMessage.calledWithMatch({ detail: { event: 'hlx-close-view' } });
  const rendered = (count) => waitUntil(
    () => $$('sp-table-row').length === count,
    `expected ${count} rows`,
  );

  /**
   * Mounts the view for a sheet URL, answering fetch from the given routes.
   * @param {Object} routes The responses by URL
   * @param {string} [url] The sheet URL
   */
  const mount = (routes, url = PREVIEW_URL) => {
    fetchStub = sinon.stub(window, 'fetch').callsFake(async (input) => {
      if (String(input).includes('_locales')) {
        return reply(DICTIONARY)();
      }
      const route = routes[String(input)];
      return route ? route() : reply('', 404)();
    });
    window.history.replaceState(null, '', `?title=Data&url=${encodeURIComponent(url)}`);
    view = document.createElement('json-view');
    document.body.append(view);
  };

  const search = (value) => {
    const field = $('sp-search');
    field.value = value;
    field.dispatchEvent(new Event('input'));
  };

  const sort = async (sortKey, sortDirection) => {
    $('sp-table').dispatchEvent(new CustomEvent('sorted', { detail: { sortKey, sortDirection } }));
    await aTimeout(20);
  };

  const toggleDiff = () => $('sp-switch').dispatchEvent(new Event('change'));

  const format = (value) => {
    const container = document.createElement('div');
    render(new JSONView().formatValue(value, PREVIEW_URL), container);
    return container.firstElementChild;
  };

  beforeEach(() => {
    postMessage = sinon.stub(window.parent, 'postMessage');
  });

  afterEach(() => {
    view?.remove();
    view = undefined;
    chromeMock.storage.local.clear();
    chromeMock.storage.onChanged.listeners = [];
    sinon.restore();
    window.history.replaceState(null, '', testPage);
  });

  it('renders every row when a cell holds text in square brackets', async () => {
    mount({
      [PREVIEW_URL]: reply(sheet([
        { name: 'selector', value: '[data-foo="bar"]' },
        { name: 'list', value: '["x","y"]' },
      ])),
    });
    await rendered(2);

    expect(column(1)[0]).to.equal('[data-foo="bar"]');
    const items = $$('sp-table-row')[1].querySelectorAll('li');
    expect([...items].map((li) => li.textContent)).to.deep.equal(['x', 'y']);
  });

  it('formats numbers, dates, links, media, lists and text', () => {
    const type = (value) => format(value).firstElementChild;

    expect(type('7').className).to.equal('number');
    expect(type('1e20').className).to.equal('number');
    expect(type('44581').textContent).to.contain('Jan 2022');
    expect(type('1700000000').textContent).to.contain('Nov 2023');
    expect(type('/en/page').querySelector('a').href).to.equal('https://main--site--org.aem.page/en/page');
    expect(type('https://example.com/a.mp4').className).to.equal('video');
    expect(type('/media_1.png').className).to.equal('image');
    expect(type('/en/*').textContent).to.equal('/en/*');
    expect(type('["a"]').className).to.equal('list');
    expect(type(['a, b']).querySelectorAll('li')).to.have.length(2);
    expect(type('plain').textContent).to.equal('plain');
    expect(format('plain').getAttribute('dir')).to.equal('ltr');
    expect(format('שלום').getAttribute('dir')).to.equal('rtl');
  });

  it('renders empty cells and changed values', () => {
    const element = new JSONView();
    const cell = (value) => {
      const container = document.createElement('div');
      render(element.renderValue(value, PREVIEW_URL), container);
      return container.textContent.replace(/\s+/g, ' ').trim();
    };

    expect(cell('')).to.equal('');
    element.diffMode = true;
    expect(cell({ diff: 'changed', preview: 'new', live: 'old' })).to.equal('new old');
    expect(cell({ diff: 'removed' })).to.equal('{"diff":"removed"}');
  });

  it('offers to copy URL and path columns', async function copyTest() {
    // the success icon is reset after 1.5s
    this.timeout(6000);
    mount({
      [PREVIEW_URL]: reply(sheet([
        {
          path: '/a', Adresse: 'https://example.com/b', name: 'x', link: '',
        },
        {
          path: '//cdn/c', Adresse: '', name: 'y', link: '',
        },
      ])),
    });
    await rendered(2);
    await aTimeout(10);
    const write = sinon.stub(navigator.clipboard, 'writeText').resolves();
    const buttons = $$('.copy-column-btn');
    expect(buttons.map((b) => b.dataset.column)).to.deep.equal(['path', 'Adresse', 'link']);

    buttons[0].click();
    await waitUntil(() => buttons[0].classList.contains('success'));
    expect(write.lastCall.args[0]).to.equal('https://main--site--org.aem.page/a\n//cdn/c');
    expect(buttons[0].querySelector('sp-icon-checkmark-circle')).to.not.equal(null);
    await waitUntil(() => buttons[0].querySelector('sp-icon-copy'), 'icon not reset', { timeout: 3000 });

    // nothing to copy
    write.resetHistory();
    buttons[2].click();
    await view.copyColumnValues('missing', null);
    expect(write.called).to.equal(false);

    // no button, and no usable URL for a prefix
    view.url = 'not a url';
    await view.copyColumnValues('path', null);
    expect(write.lastCall.args[0]).to.equal('/a\n//cdn/c');
    view.url = undefined;
    await view.copyColumnValues('path', document.createElement('button'));

    const error = sinon.stub(console, 'error');
    write.rejects(new Error('denied'));
    await view.copyColumnValues('path', null);
    expect(error.calledOnce).to.equal(true);

    view.filteredData = { data: [] };
    write.resetHistory();
    await view.copyColumnValues('path', null);
    view.diffMode = true;
    await view.copyColumnValues('path', null);
    expect(write.called).to.equal(false);
  });

  it('switches between the sheets of a workbook and searches them', async () => {
    mount({
      [PREVIEW_URL]: reply(multiSheet({
        first: sheet([{ name: 'apple' }, { name: 'banana' }]),
        second: sheet([{ name: 'cherry' }]),
        empty: {},
      })),
    });
    await rendered(2);
    expect($$('sp-action-button').map((b) => b.textContent.trim())).to.deep.equal(['first', 'second']);
    expect($('.stats').textContent.trim()).to.equal('2 of 2');

    search('ban');
    await rendered(1);
    expect(column(0)).to.deep.equal(['banana']);
    search('');
    await rendered(2);

    $$('sp-action-button')[1].click();
    await waitUntil(() => column(0)[0] === 'cherry');
    expect(view.selectedTabIndex).to.equal(1);
  });

  it('searches a single sheet and reports when nothing matches', async () => {
    mount({ [PREVIEW_URL]: reply(sheet([{ name: 'apple' }, { name: 'banana' }])) });
    await rendered(2);
    $('sp-search').dispatchEvent(new Event('submit', { cancelable: true }));

    search('APP');
    await rendered(1);
    search('zzz');
    await waitUntil(() => $('sp-illustrated-message')?.getAttribute('heading') === 'No results');

    const spy = sinon.spy();
    view.debounceFilterRUM(spy, 5)('a');
    await waitUntil(() => spy.called);
    view.trackFilterRUM();
  });

  it('sorts a sheet by a column', async () => {
    mount({ [PREVIEW_URL]: reply(sheet([{ name: 'b' }, { name: 'c' }, { name: 'a' }])) });
    await rendered(3);

    await sort('name', 'asc');
    expect(column(0)).to.deep.equal(['a', 'b', 'c']);
    expect($('sp-table-head-cell[sort-key="name"]').getAttribute('sort-direction')).to.equal('asc');
    await sort('name', 'desc');
    expect(column(0)).to.deep.equal(['c', 'b', 'a']);
    // a key without a header cell
    await sort('other', 'asc');

    view.filteredData = sheet([{ line: 2, name: 'b' }, { line: 1, name: 'a' }]);
    await rendered(2);
    await sort('line', 'asc');
    expect(view.filteredData.data.map((row) => row.line)).to.deep.equal([1, 2]);
    await sort('line', 'desc');
    expect(view.filteredData.data.map((row) => row.line)).to.deep.equal([2, 1]);
  });

  it('sorts the differences', async () => {
    const element = new JSONView();
    const table = document.createElement('sp-table');
    Object.defineProperty(element, 'table', { get: () => Promise.resolve(table) });
    const event = { detail: { sortKey: 'name', sortDirection: 'asc' } };

    element.diffMode = true;
    element.diffData = { data: [{ name: 'b' }, { name: 'a' }], columns: ['name'] };
    await element.onTableSorted(event);
    expect(table.items.map((row) => row.name)).to.deep.equal(['a', 'b']);

    element.diffData = undefined;
    await element.onTableSorted(event);
    expect(table.items).to.deep.equal([]);

    element.diffMode = false;
    element.filteredData = undefined;
    await element.onTableSorted(event);
    expect(table.items).to.deep.equal([]);
  });

  it('hides the counts when the data has no total', async () => {
    mount({ [PREVIEW_URL]: reply(sheet([{ name: 'a' }])) });
    await rendered(1);
    view.originalData = { total: 3 };
    view.filteredData = { ':type': 'multi-sheet', ':names': [], data: undefined };
    await aTimeout(20);
    view.originalData = undefined;
    view.filteredData = sheet([{ name: 'a' }]);
    await rendered(1);
    expect($('.stats')).to.equal(null);
  });

  it('keeps the table head and body scrolled together', async () => {
    mount({ [PREVIEW_URL]: reply(sheet([{ name: 'a' }])) });
    await rendered(1);
    await aTimeout(10);
    $('sp-table-head').dispatchEvent(new Event('scroll'));
    $('sp-table-body').dispatchEvent(new Event('scroll'));
    expect($('sp-table-head').scrollLeft).to.equal($('sp-table-body').scrollLeft);
  });

  it('follows the theme and can be closed', async () => {
    chromeMock.storage.local.set({ theme: 'light' });
    mount({ [PREVIEW_URL]: reply(sheet([], { total: 0 })) });
    await waitUntil(() => $('sp-illustrated-message')?.getAttribute('heading') === 'No data');
    expect($('theme-wrapper').getAttribute('theme')).to.equal('light');
    expect($('.stats')).to.equal(null);

    const [onChanged] = chromeMock.storage.onChanged.listeners;
    chromeMock.storage.local.set({ theme: 'dark' });
    await onChanged({ theme: { newValue: 'dark' } }, 'sync');
    expect(view.theme).to.equal('light');
    await onChanged({ theme: { newValue: 'dark' } }, 'local');
    expect(view.theme).to.equal('dark');

    view.onCloseView(false);
    expect(closed()).to.equal(true);
    postMessage.resetHistory();
    $('button[variant="primary"]').click();
    expect(closed()).to.equal(true);
    view.renderEmptyState('unknown');
  });

  [
    ['a failed request', reply('', 500)],
    ['invalid JSON', reply('not json')],
    ['JSON that is not a sheet', reply({ hello: 'world' })],
    ['a sheet without data', reply({ ':type': 'sheet' })],
    ['a workbook without data', reply(multiSheet({ first: {} }))],
  ].forEach(([name, route]) => {
    it(`closes on ${name}`, async () => {
      mount({ [PREVIEW_URL]: route });
      await waitUntil(closed);
      expect($('sp-table')).to.equal(null);
    });
  });

  it('stays open for an empty URL and closes without one', async () => {
    mount({}, '');
    await aTimeout(50);
    expect(closed()).to.equal(false);
    view.remove();
    sinon.restore();

    postMessage = sinon.stub(window.parent, 'postMessage');
    sinon.stub(window, 'fetch').callsFake(async () => reply(DICTIONARY)());
    window.history.replaceState(null, '', '?title=Data');
    view = document.createElement('json-view');
    document.body.append(view);
    await waitUntil(closed);
  });

  it('shows the differences between preview and live', async () => {
    mount({
      [PREVIEW_URL]: reply(sheet([{ name: 'same' }, { name: 'new' }, { name: 'dup' }, { name: 'dup' }])),
      [LIVE_URL]: reply(sheet([{ name: 'same' }, { name: 'old' }, { name: 'dup' }])),
    });
    await rendered(4);

    toggleDiff();
    await waitUntil(() => view.originalDiffData);
    const summary = () => view.diffData.data.map((row) => `${row.line}:${row.name}:${row.diff || ''}`);
    expect(summary()).to.deep.equal([
      '2:new:added', '2:old:removed', '3:dup:added', '3:dup:removed', '4:dup:added',
    ]);
    await waitUntil(() => $('sp-table-cell.line[data-diff="added"]'));

    const showAll = $('input[type="checkbox"]');
    search('dup');
    showAll.click();
    expect(view.diffData.data.map((row) => row.name)).to.deep.equal(['dup', 'dup', 'dup']);
    search('');
    expect(summary()[0]).to.equal('1:same:');
    showAll.click();

    search('nothing');
    await waitUntil(() => $('sp-illustrated-message'));
    search('');

    toggleDiff();
    await waitUntil(() => !view.diffMode && !view.isLoading);
    expect(view.filteredData).to.equal(view.originalData);
    toggleDiff();
    await waitUntil(() => view.diffMode && !view.isLoading);

    // live data fetched earlier, diff not computed yet
    view.diffMode = false;
    view.originalDiffData = undefined;
    await view.toggleDiffView();
    expect(view.originalDiffData.data).to.have.length(5);

    view.liveData = undefined;
    view.toggleShowAll({ target: { checked: true } });
    expect(view.showAll).to.equal(true);
  });

  it('opens with the differences when the URL asks for them', async () => {
    const url = `${PREVIEW_URL}?diff=only`;
    mount({
      [url]: reply(sheet([{ name: 'a' }])),
      [`${LIVE_URL}?diff=only`]: reply(sheet([{ name: 'a' }])),
    }, url);
    await waitUntil(() => $('sp-illustrated-message')?.getAttribute('heading') === 'No differences');
    expect(view.showAll).to.equal(false);
  });

  it('opens with all rows when the URL asks for them', async () => {
    const url = `${PREVIEW_URL}?diff=all`;
    mount({
      [url]: reply(sheet([{ name: 'a' }])),
      [`${LIVE_URL}?diff=all`]: reply(sheet([{ name: 'a' }])),
    }, url);
    await waitUntil(() => view.originalDiffData);
    expect(view.showAll).to.equal(true);
    expect(view.diffData.data).to.have.length(1);
  });

  it('treats a missing live sheet as empty', async () => {
    mount({ [PREVIEW_URL]: reply(sheet([{ name: 'a' }], { columns: ['name'] })) });
    await rendered(1);
    toggleDiff();
    await waitUntil(() => view.originalDiffData);
    expect(view.diffData.data).to.deep.equal([{ name: 'a', diff: 'added', line: 1 }]);
  });

  it('treats a missing live workbook as empty', async () => {
    mount({ [PREVIEW_URL]: reply(multiSheet({ first: sheet([{ name: 'a' }]) })) });
    await rendered(1);
    toggleDiff();
    await waitUntil(() => view.originalDiffData);
    expect(view.diffData.first.data).to.deep.equal([{ name: 'a', diff: 'added', line: 1 }]);
  });

  it('compares a workbook sheet by sheet', async () => {
    const workbook = (name) => multiSheet({ first: sheet([{ name }]) });
    mount({ [PREVIEW_URL]: reply(workbook('a')), [LIVE_URL]: reply(workbook('b')) });
    await rendered(1);
    toggleDiff();
    await waitUntil(() => view.originalDiffData);
    expect(view.diffData.first.data.map((row) => row.diff)).to.deep.equal(['added', 'removed']);
  });

  it('keeps going when the live sheet cannot be loaded', async () => {
    mount({ [PREVIEW_URL]: reply(sheet([{ name: 'a' }])), [LIVE_URL]: reply('not json') });
    await rendered(1);
    const warn = sinon.stub(console, 'warn');
    toggleDiff();
    await waitUntil(() => warn.called);
    expect(view.liveDataLoaded).to.equal(false);

    toggleDiff();
    fetchStub.resolves(new Response('', { status: 500 }));
    view.liveData = undefined;
    toggleDiff();
    await waitUntil(() => view.liveDataLoaded);
    expect(view.originalDiffData).to.equal(undefined);
  });

  [
    ['an existing', true],
    ['a missing', false],
  ].forEach(([name, exists]) => {
    it(`loads every batch of a large sheet with ${name} live version`, async () => {
      const big = sheet([{ name: 'a' }], { total: 1500 });
      const batch = reply({ data: [{ name: 'b' }] });
      mount({
        [PREVIEW_URL]: reply(big),
        [`${PREVIEW_URL}?offset=1000&limit=500`]: batch,
        ...(exists ? {
          [LIVE_URL]: reply(big),
          [`${LIVE_URL}?offset=1000&limit=500`]: batch,
        } : {}),
      });
      await rendered(1);
      toggleDiff();
      await waitUntil(() => view.originalDiffData);
      expect(view.originalData.data).to.have.length(2);
    });
  });

  it('pages through very large sheets', async () => {
    mount({
      [PREVIEW_URL]: reply(sheet([{ name: 'a' }])),
      [`${PREVIEW_URL}?offset=1000&limit=9500`]: reply({}),
    });
    await rendered(1);

    expect((await view.fetchAllItems(PREVIEW_URL, 10500)).data).to.have.length(1);
    expect(await view.fetchAllItems(PREVIEW_URL, 10)).to.equal(view.originalData);
    view.liveData = { data: [] };
    expect(await view.fetchAllItems(LIVE_URL, 10, true)).to.equal(view.liveData);

    view.isLoading = true;
    const error = await view.fetchAllItems(LIVE_URL, 1500, true).catch((e) => e);
    expect(error.message).to.equal('Failed to fetch batch at offset 1000: 404');
    expect(view.isLoading).to.equal(false);
  });

  it('handles incomplete data when comparing', () => {
    const element = new JSONView();
    const warn = sinon.stub(console, 'warn');
    const preview = { data: [{ name: 'a' }] };

    expect(element.computeDiff(preview, undefined)).to.equal(preview);
    expect(element.computeDiff(undefined, preview)).to.equal(undefined);
    expect(warn.callCount).to.equal(2);

    const diff = {};
    expect(element.compareRows(preview, undefined, diff)).to.equal(diff);
    expect(element.compareRows(preview, {}, diff)).to.equal(diff);

    ['0', 'z'].forEach((gone) => {
      const { data } = element.compareRows(
        { data: [{ name: 'm' }] },
        { data: [{ name: gone }, { name: 'm' }] },
        {},
      );
      expect(data.map((row) => row.name)).to.deep.equal(['m', gone]);
    });
    expect(element.isUrlOrPathColumn('other')).to.equal(false);

    element.showAll = false;
    const workbook = multiSheet({ first: { data: [{ name: 'a' }] }, second: {} });
    const result = element.computeDiff(workbook, multiSheet({ first: { data: [] }, second: {} }));
    expect(result.first.data).to.deep.equal([{ name: 'a', diff: 'added', line: 1 }]);
    expect(element.computeDiff({ total: 0 }, {}).data).to.equal(undefined);
  });
});
