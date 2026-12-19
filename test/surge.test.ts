import { test } from 'node:test';
import assert from 'node:assert/strict';
import { surgeForBot, surgeSettingsError, parseInspectWindows, DEFAULT_SURGE_SETTINGS, surgePct } from '../shared/model.ts';
test('cài đặt mưa / giờ đêm / thanh tra', () => {
  assert.deepEqual(surgeForBot({}), DEFAULT_SURGE_SETTINGS);
  assert.equal(surgeForBot({ rainOn: true, rainMultiplier: 1.4 }).rainMultiplier, 1.4);
  assert.equal(surgeForBot({ rainMultiplier: 9 }).rainMultiplier, 1.3);
  assert.equal(surgeForBot({ nightStart: '23:00', nightEnd: '22:00' }).nightStart, '22:00');
  assert.equal(surgeForBot({ inspectWindows: 'abc' }).inspectWindows, '09:00-12:00,15:00-22:00');
  assert.equal(surgeSettingsError({ rainMultiplier: 1.3, nightStart: '22:00', nightEnd: '23:59', nightMultiplier: 1.5, nightNoticeMin: 20, inspectWindows: '09:00-12:00,15:00-22:00' }), null);
  assert.match(String(surgeSettingsError({ rainMultiplier: 0.5 })), /mưa/);
  assert.match(String(surgeSettingsError({ nightStart: '23:00', nightEnd: '22:00' })), /đêm/);
  assert.match(String(surgeSettingsError({ inspectWindows: '9-12' })), /thanh tra/);
  assert.deepEqual(parseInspectWindows('09:00-12:00, 15:00-22:00'), [{ start: '09:00', end: '12:00' }, { start: '15:00', end: '22:00' }]);
  assert.equal(surgePct(1.3), '30%'); assert.equal(surgePct(1.5), '50%');
});
