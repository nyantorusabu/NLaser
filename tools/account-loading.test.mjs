import test from 'node:test';
import assert from 'node:assert/strict';
import {mountAccountSettings} from '../web/account-stage.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
function element() {
  return {hidden: false, disabled: false, textContent: '', setAttribute() {}, addEventListener() {}};
}
function mount(client) {
  const link = element(), unlink = element(), status = element();
  const root = {querySelector: id => ({'#account-link': link, '#account-unlink': unlink, '#account-status': status})[id]};
  const settings = mountAccountSettings(root, client, null);
  return {settings, link, unlink, status};
}

test('the account check animates while it loads instead of sitting still', async () => {
  const {settings, status} = mount({sharedSession: false, session: () => new Promise(() => {}), start: async () => ({}), unlink: async () => ({})});
  settings.open();
  const first = status.textContent;
  assert.match(first, /^アカウント情報を確認しています[…]+$/);
  await sleep(1100);
  const second = status.textContent;
  assert.match(second, /^アカウント情報を確認しています[…]+$/);
  assert.notEqual(second, first, 'the dots cycle while the check is pending');
  settings.close();
  const frozen = status.textContent;
  await sleep(600);
  assert.equal(status.textContent, frozen, 'closing the tab stops the animation');
});

test('a resolved account check settles on a real state', async () => {
  const {settings, status, link} = mount({sharedSession: false, session: async () => ({available: false}), start: async () => ({}), unlink: async () => ({})});
  settings.open();
  await sleep(50);
  assert.equal(status.textContent, 'アカウント連携は未構成です');
  assert.equal(link.hidden, true);
  settings.close();
});
