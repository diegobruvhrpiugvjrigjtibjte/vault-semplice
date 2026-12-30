'use strict';
// Compatibility stub only. Actual interactive authentication is in account.js.
// Never return a fabricated credential that could be mistaken for real authentication.
const SITE_URL = 'https://vaultsemplice.com';
async function loginViaBrowser() {
  throw new Error('Legacy authentication is disabled; use account.login()');
}
module.exports = { loginViaBrowser, SITE_URL };
