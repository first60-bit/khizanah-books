import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isValidIsbn10,
  isValidIsbn13,
  isbn10To13,
  validateIsbnInput,
} from '../.test-dist/utils/isbn.js';

test('validates ISBN-13 checksums accurately', () => {
  assert.equal(isValidIsbn13('9780140449136'), true);
  assert.equal(isValidIsbn13('978-0-14-044913-6'), true);
  assert.equal(isValidIsbn13('9780140449135'), false);
});

test('validates ISBN-10 checksums including X check digit', () => {
  assert.equal(isValidIsbn10('0306406152'), true);
  assert.equal(isValidIsbn10('043942089X'), true);
  assert.equal(isValidIsbn10('0-439-42089-x'), true);
  assert.equal(isValidIsbn10('0306406153'), false);
});

test('supports Arabic-Indic digits in ISBN validation', () => {
  assert.equal(isValidIsbn13('٩٧٨٠١٤٠٤٤٩١٣٦'), true);
  assert.equal(isValidIsbn13('٩٧٨٠١٤٠٤٤٩١٣٥'), false);
  const validArabic = validateIsbnInput('٩٧٨-٠-١٤-٠٤٤٩١٣-٦');
  assert.equal(validArabic.isIsbnAttempt, true);
  assert.equal(validArabic.valid, true);
  assert.equal(validArabic.format, 'ISBN-13');
  assert.equal(validArabic.normalized, '9780140449136');
});

test('converts valid ISBN-10 to ISBN-13', () => {
  assert.equal(isbn10To13('0306406152'), '9780306406157');
  assert.equal(isbn10To13('0306406153'), '');
});

test('distinguishes book titles from malformed ISBN attempts', () => {
  const titleCheck = validateIsbnInput('العادات الذرية');
  assert.equal(titleCheck.isIsbnAttempt, false);
  assert.equal(titleCheck.valid, false);

  const badIsbn = validateIsbnInput('9780140449135');
  assert.equal(badIsbn.isIsbnAttempt, true);
  assert.equal(badIsbn.valid, false);
  assert.ok(badIsbn.error && badIsbn.error.length > 0);
});
