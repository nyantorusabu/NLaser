// Sample plugin (WS8, docs/plugin-system.md §9) — TEST FIXTURE ONLY.
// Never enabled by default, never listed as an available plugin in the
// UI, loadable only by the plugin tests. Manifest: permissions
// ["ui.addButton", "ui.customScreen", "draw.override"]; declares no
// account / cloud permissions.
//
// One deviation from the contract's sketch: event handlers take the
// event object as one parameter (`event`) and read its fields, because
// the step-(2) parser does not support destructuring in parameter
// lists yet (`export function onPhase({phase})` is rejected). The
// behaviour is identical: title phase adds the button, post-draw on the
// title screen draws the marker.
export const SAMPLE_PLUGIN_MANIFEST = Object.freeze({
  id: 'sample-plugin',
  name: 'Sample Plugin',
  permissions: Object.freeze(['ui.addButton', 'ui.customScreen', 'draw.override']),
  events: Object.freeze(['onPhase', 'onDraw']),
});

export const SAMPLE_PLUGIN_SOURCE = `
// Sample Plugin — test fixture only. Never enabled by default.
export const manifest = {
  id: "sample-plugin",
  name: "Sample Plugin",
  permissions: ["ui.addButton", "ui.customScreen", "draw.override"],
  events: ["onPhase", "onDraw"],
};

// Adds one button to the title screen. The button opens the custom screen.
export function onPhase(event) {
  if (event.phase !== "title") return;
  api.ui.addButton({
    screen: "title",
    id: "sample-open",
    label: "Sample",
    onPress: () => api.ui.openScreen("sample"),
  });
}

// Registers a custom screen with its own draw + input.
api.ui.customScreen({
  id: "sample",
  draw(ctx) { },
  onInput(input) { },
});

// Draw override: draws a marker on the title screen, after the host's
// own drawing, in its own layer. Replaces nothing.
export function onDraw(event) {
  if (event.screen !== "title" || event.stage !== "post") return;
  api.draw.rect({ x: 8, y: 8, w: 24, h: 24, color: "#88ddff" });
}
`;

// Variant that additionally declares nyaitter.account, with its reason,
// for the separate-approval tests (contract §9). The account call must
// fail as a permission error when that separate approval is declined,
// while button + screen + draw keep working.
export const SAMPLE_PLUGIN_ACCOUNT_SOURCE = SAMPLE_PLUGIN_SOURCE
  .replace('permissions: ["ui.addButton", "ui.customScreen", "draw.override"],',
    'permissions: ["ui.addButton", "ui.customScreen", "draw.override", "nyaitter.account"],\n  accountReason: "Show the linked Nyaitter profile name on the custom screen.",')
  .replace(`  });
}

// Registers a custom screen`, `  });
  api.account.profile();
}

// Registers a custom screen`);
