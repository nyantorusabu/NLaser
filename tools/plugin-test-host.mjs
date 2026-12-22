// Fake host adapter for the Plugin tests (docs/plugin-system.md §4).
// Implements the `host` contract of web/plugin-api.mjs with in-memory
// state, recording every call so tests can observe what a plugin did.
// Nothing here touches the real app, DOM, network or storage.
export function createFakePluginHost({ranked = false} = {}) {
  const calls = [];
  const screens = new Map();
  const buttons = new Map();
  const settings = new Map([['volume', 8], ['speed', 1]]);
  const host = {
    calls, screens, buttons, settings,
    phase: () => 'title',
    ranked: () => ranked,
    playRead: () => ({phase: 'playing', score: {score: 123, combo: 4}, progress: {percent: 50}, chart: {id: 'chart-1'}}),
    playControl: (action, arg) => { calls.push(['playControl', action, arg]); },
    inputRead: () => ({keys: ['a', 's'], mouseX: 10, mouseY: 20, mouseDown: true}),
    inputInject: input => { calls.push(['inputInject', JSON.parse(JSON.stringify(input))]); },
    audioRead: () => ({musicLevel: 0.5, sfxLevel: 0.25, timeMs: 1000}),
    settingsKeys: () => ['volume', 'speed'],
    settingsRead: key => settings.get(key),
    settingsWrite: (key, value) => { settings.set(key, value); calls.push(['settingsWrite', key, value]); },
    editorRead: () => ({notes: 3}),
    editorWrite: edit => { calls.push(['editorWrite', JSON.parse(JSON.stringify(edit))]); },
    uiAddButton: button => { buttons.set(button.id, button); calls.push(['uiAddButton', button.id]); },
    uiRemoveButton: id => { buttons.delete(id); calls.push(['uiRemoveButton', id]); },
    uiRegisterScreen: screen => { screens.set(screen.id, screen); calls.push(['uiRegisterScreen', screen.id]); },
    uiOpenScreen: id => { calls.push(['uiOpenScreen', id]); },
    uiCloseScreen: () => { calls.push(['uiCloseScreen']); },
    layout: () => ({width: 480, height: 360}),
    broker: {
      account: (call, arg) => { calls.push(['broker.account', call, arg]); return {name: 'tester'}; },
      cloud: (call, arg) => { calls.push(['broker.cloud', call, arg]); return {scope: arg}; },
    },
  };
  return host;
}
