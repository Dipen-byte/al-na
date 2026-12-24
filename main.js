/*
 * main.js - everything the browser does on the website
 * ---------------------------------------------------------------
 * 1. Language switch (English <-> Arabic)
 * 2. Mobile menu
 * 3. Quote form: check the fields, then send them safely to the server
 *
 * It is wrapped in a function so our variables never clash with anything else.
 * Translations are loaded first from translations.js.
 */
(function () {
  'use strict';

  // Small shortcuts so the code below stays short and readable.
  // $('#id')  -> first matching element      $$('.class') -> list of all matches
  function $(selector, parent)  { return (parent || document).querySelector(selector); }
  function $$(selector, parent) { return Array.prototype.slice.call((parent || document).querySelectorAll(selector)); }


  /* ===============================================================
   * 1. LANGUAGE SWITCH
   * ===============================================================
   * Idea: the English text is already in the HTML. When the page loads we
   * remember it, so we can put it back if the visitor returns to English.
   * Arabic comes from translations.js.
   */
  var arabic  = window.TRANSLATIONS.ar;
  var english = {};              // filled in below from the page itself
  var currentLang = 'en';

  // Remember the original English text of every translatable element.
  $$('[data-i18n]').forEach(function (el) {
    var key = el.dataset.i18n;
    if (!(key in english)) english[key] = el.innerHTML;
  });
  $$('[data-i18n-ph]').forEach(function (el) {            // placeholders (text inside empty inputs)
    english[el.dataset.i18nPh] = el.getAttribute('placeholder');
  });

  // Messages that only appear after the form is used (not present in the HTML).
  english.ok   = 'Thank you! Your request has been received. We will contact you shortly.';
  english.no   = 'Could not send. Please call us or use WhatsApp.';
  english.wait = 'Sending…';
  english.rate = 'Too many attempts. Please try again later or call us.';

  // Get the text for a key in the language that is currently selected.
  function text(key) {
    var dictionary = currentLang === 'ar' ? arabic : english;
    return dictionary[key] || english[key] || '';           // fall back to English if a key is missing
  }

  function setLanguage(lang, remember) {
    currentLang = lang;

    // Arabic is written right-to-left, so the whole page direction must flip.
    document.documentElement.lang = lang;
    document.documentElement.dir  = (lang === 'ar') ? 'rtl' : 'ltr';

    // Swap the text of every translatable element.
    // (innerHTML is safe here: the strings are our own, never typed by visitors.)
    $$('[data-i18n]').forEach(function (el) {
      var value = text(el.dataset.i18n);
      if (value) el.innerHTML = value;
    });
    $$('[data-i18n-ph]').forEach(function (el) {
      el.setAttribute('placeholder', text(el.dataset.i18nPh));
    });

    $('#lang').value = lang;                                 // keep the dropdown in sync
    document.title = (lang === 'ar')
      ? 'النظافة الذهبية لخدمات التنظيف ش.ذ.م.م | خدمات تنظيف احترافية في دبي'
      : 'Al Nadhafa Aldhahabia Cleaning Services L.L.C. | Professional Cleaning in Dubai';

    // Save the choice so the visitor gets the same language next time.
    if (remember) {
      try { localStorage.setItem('lang', lang); } catch (e) { /* storage blocked - not a problem */ }
    }
  }

  // When the visitor picks a language from the dropdown...
  $('#lang').addEventListener('change', function () {
    setLanguage(this.value === 'ar' ? 'ar' : 'en', true);
  });

  // On page load: use the language they chose last time (if any).
  var savedLang = null;
  try { savedLang = localStorage.getItem('lang'); } catch (e) { /* ignore */ }
  if (savedLang === 'ar') setLanguage('ar', false);

  // Footer year updates itself, so it never goes out of date.
  $('#yr').textContent = new Date().getFullYear();


  /* ===============================================================
   * 2. MOBILE MENU (the "hamburger" button)
   * =============================================================== */
  var burger = $('#burger');
  var menu   = $('#nav');

  function closeMenu() {
    menu.classList.remove('open');
    burger.setAttribute('aria-expanded', 'false');           // tells screen readers the menu is closed
  }

  burger.addEventListener('click', function () {
    var isOpen = menu.classList.toggle('open');              // show / hide the menu
    burger.setAttribute('aria-expanded', String(isOpen));
  });

  // Close the menu after tapping a link, or when pressing the Escape key.
  $$('#nav a').forEach(function (link) { link.addEventListener('click', closeMenu); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });


  /* ===============================================================
   * 3. QUOTE FORM
   * ===============================================================
   * Steps when the visitor presses "Send request":
   *   a) check every field in the browser (fast feedback, nicer errors)
   *   b) get a one-time security token from the server (stops forged forms)
   *   c) send the data as JSON
   *   d) show a success or error message
   * The server checks everything AGAIN - never trust the browser alone.
   */
  var form      = $('#form');
  var statusBox = $('#status');
  var sendBtn   = $('#send');
  var pageLoadedAt = Date.now();     // used to spot bots that submit instantly
  var csrfToken = null;              // security token, see getToken()

  // Simple patterns for an email and a phone number (digits, spaces, + - ( ) ).
  var EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[A-Za-z]{2,}$/;
  var PHONE_PATTERN = /^\+?[0-9][0-9\s\-()]{6,18}$/;

  // Ask the server for a fresh security (CSRF) token.
  // The server also stores a matching secret in a cookie. When we send the form,
  // the server compares both - a fake site cannot read our token, so it cannot fake a form.
  function getToken() {
    return fetch('/api/csrf', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (response) { return response.json(); })
      .then(function (data) { csrfToken = data.token; return csrfToken; });
  }
  getToken().catch(function () { /* we will try again when the form is sent */ });

  // Show or hide the red error under one field. Returns true when the field is bad.
  function flag(fieldId, isBad) {
    var input = $('#' + fieldId);
    input.closest('.field').classList.toggle('bad', isBad);  // CSS shows the red message
    input.setAttribute('aria-invalid', String(isBad));
    return isBad;
  }

  // Check all fields. Returns true only when everything is fine.
  function formIsValid() {
    var value = function (id) { return $('#' + id).value.trim(); };

    var problems = [
      flag('name',    value('name').length < 2),
      flag('phone',   !PHONE_PATTERN.test(value('phone'))),
      flag('email',   value('email') !== '' && !EMAIL_PATTERN.test(value('email'))),  // email is optional
      flag('service', value('service') === ''),
      flag('message', value('message').length < 5),
      flag('consent', !$('#consent').checked)
    ];
    return problems.indexOf(true) === -1;                    // true = no problems found
  }

  // Once a field shows an error, re-check as the visitor fixes it.
  $$('input, select, textarea', form).forEach(function (field) {
    field.addEventListener('input', function () {
      if (field.closest('.field.bad')) formIsValid();
    });
  });

  function showStatus(kind, message) {
    statusBox.className = 'status ' + kind;                  // kind: 'ok' (green) or 'no' (red)
    statusBox.textContent = message;                         // textContent = always safe, never HTML
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();                                  // stop the normal page reload

    // a) Local check first.
    if (!formIsValid()) {
      var firstBad = $('.field.bad input, .field.bad select, .field.bad textarea', form);
      if (firstBad) firstBad.focus();                        // jump to the first mistake
      return;
    }

    sendBtn.disabled = true;                                 // prevent double-clicking
    showStatus('', text('wait'));

    // The data we send. "website" is a hidden trap field: humans never fill it,
    // many bots do. "elapsed" tells the server how long the form was open.
    var data = {
      name:    $('#name').value,
      phone:   $('#phone').value,
      email:   $('#email').value,
      service: $('#service').value,
      message: $('#message').value,
      consent: $('#consent').checked,
      website: form.elements.website.value,
      elapsed: Date.now() - pageLoadedAt
    };

    // b) + c) Use the token we already have (or fetch one), then send.
    var tokenReady = csrfToken ? Promise.resolve(csrfToken) : getToken();

    tokenReady
      .then(function (token) {
        return fetch('/api/contact', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
          body: JSON.stringify(data)
        });
      })
      .then(function (response) {
        if (response.status === 429) throw new Error('rate'); // too many requests from this visitor
        return response.json().then(function (result) {
          if (!response.ok || !result.ok) throw new Error('fail');
        });
      })
      // d) Success: clear the form and thank the visitor.
      .then(function () {
        form.reset();
        showStatus('ok', text('ok'));
        pageLoadedAt = Date.now();
      })
      // d) Failure: show a friendly message (details are never shown to visitors).
      .catch(function (error) {
        showStatus('no', error.message === 'rate' ? text('rate') : text('no'));
      })
      // Always: get a fresh one-time token and let the visitor use the button again.
      .then(function () {
        getToken().catch(function () {});
        sendBtn.disabled = false;
      });
  });
})();
