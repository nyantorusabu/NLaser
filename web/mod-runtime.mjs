// Facade for the safe chart-local Mod runtime. Sprite3 and compiled Hikkaku
// TypeScript run through the bounded block sandbox; dedicated-API TypeScript
// runs through the bounded API sandbox. Nothing is wired into gameplay here.
import {ModUnsupportedError} from './mod-errors.mjs';
import {parseModTypeScript} from './mod-ts.mjs';
import {buildHikkakuSprite} from './mod-hikkaku.mjs';
import {createScratchSandbox} from './mod-scratch-runtime.mjs';
import {createApiRuntime} from './mod-api.mjs';

/**
 * @param {'sprite3'|'hikkaku-ts'|'rustlaser-ts'} language
 * @param {{text?:string, target?:object}} input
 * @param {object} options parity with createScratchSandbox/createApiRuntime
 */
export function createModSandbox(language, {text, target} = {}, options = {}) {
  if (language === 'rustlaser-ts') {
    if (typeof text !== 'string') throw new ModUnsupportedError('専用APIのスクリプト本文が必要です。');
    return {kind: 'api', ...createApiRuntime(parseModTypeScript(language, text), options)};
  }
  if (language === 'hikkaku-ts') {
    if (typeof text !== 'string') throw new ModUnsupportedError('Hikkakuスクリプトの本文が必要です。');
    const sprite = target ?? buildHikkakuSprite(parseModTypeScript(language, text), options.builderLimits);
    return {kind: 'blocks', ...createScratchSandbox(sprite, options)};
  }
  if (language === 'sprite3') {
    if (!target) throw new ModUnsupportedError('Sprite3のスプライトデータが必要です。');
    return {kind: 'blocks', ...createScratchSandbox(target, options)};
  }
  throw new ModUnsupportedError(`未対応のMod言語です: ${language}`);
}
