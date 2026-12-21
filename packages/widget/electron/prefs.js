'use strict';
const fs = require('node:fs');
const path = require('node:path');

const OPACITY_CHOICES = [1, 0.85, 0.7, 0.55];
const LANGUAGE_CHOICES = ['auto', 'he', 'en'];
const DEFAULTS = { autoHide: false, opacity: 1, setupDeclined: false, language: 'auto' };

/** Accepts only known keys with sane values: the file is user-editable, so never trust it. */
function normalize(raw) {
  const value = raw && typeof raw === 'object' ? raw : {};
  return {
    autoHide: value.autoHide === true,
    opacity: OPACITY_CHOICES.includes(value.opacity) ? value.opacity : DEFAULTS.opacity,
    setupDeclined: value.setupDeclined === true,
    language: LANGUAGE_CHOICES.includes(value.language) ? value.language : DEFAULTS.language,
  };
}

function loadPrefs(file) {
  try {
    return normalize(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return { ...DEFAULTS };
  }
}

function savePrefs(file, prefs) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, JSON.stringify(normalize(prefs)), { mode: 0o600 });
  } catch {
    /* preferences are a convenience; never fail */
  }
}

module.exports = { LANGUAGE_CHOICES, OPACITY_CHOICES, loadPrefs, savePrefs, normalize };
