import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { withAlpha } from '../mods/flock/color.js';

describe('withAlpha', () => {
  test('adds an opacity to a color without one', () => {
    assert.equal(withAlpha('#3b82f6', 0.5), '#3b82f680');
    assert.equal(withAlpha('#fff', 1), '#ffffffff');
  });

  test("multiplies a color's own opacity instead of appending to it", () => {
    // The theme's border, #ffffff18, at half: what broke the filter chips.
    assert.equal(withAlpha('#ffffff18', 0.5), '#ffffff0c');
    assert.equal(withAlpha('#f008', 0.5), '#ff000044');
  });

  test('keeps the opacity between 0 and 1', () => {
    assert.equal(withAlpha('#000000', 2), '#000000ff');
    assert.equal(withAlpha('#000000', -1), '#00000000');
  });

  test('leaves anything else alone', () => {
    assert.equal(withAlpha('red', 0.5), 'red');
    assert.equal(withAlpha(undefined, 0.5), undefined);
    assert.equal(withAlpha('#12345', 0.5), '#12345');
  });
});
