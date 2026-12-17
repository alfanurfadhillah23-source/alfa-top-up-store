import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');

test('firestore.rules exists and enforces hardened Eight Pillars invariants', () => {
  assert.equal(fs.existsSync(rulesPath), true, 'firestore.rules must exist');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // 1. Rules version 2 & default deny safety net
  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write:\s*if false;/);

  // 2. Verified admin email check (blocks email spoofing without email_verified == true)
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /alfanurfadhillah23@gmail\.com/);

  // 3. No public list scraping on orders or store_settings
  assert.match(rules, /match \/orders\/\{orderId\}[\s\S]*allow list:\s*if isAdmin\(\);/);
  assert.match(rules, /match \/store_settings\/\{settingId\}[\s\S]*allow list:\s*if isAdmin\(\);/);

  // 4. PII isolation subcollection readable only by admin and atomic on create
  assert.match(rules, /match \/private\/\{docId\}[\s\S]*allow read:\s*if isAdmin\(\)/);
  assert.match(rules, /existsAfter\(/);

  // 5. Strict validation helpers and affectedKeys guards
  assert.match(rules, /function isValidOrder\(data\)/);
  assert.match(rules, /function isValidCatalogItem\(data\)/);
  assert.match(rules, /function isValidStoreSettings\(data\)/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /data\.totalAmount == data\.itemPrice \+ data\.adminFee/);
  assert.match(rules, /deliveryProofSn/);
  assert.match(rules, /providerSku/);
  assert.match(rules, /promoCode/);
  assert.match(rules, /discountAmount/);
  assert.match(rules, /PROMO-GRATIS-100/);
  assert.doesNotMatch(rules, /alfacode234dhekd/);
  assert.match(rules, /return existing\(\)\.status == 'pending' && incoming\(\)\.status == 'paid';/);
});

