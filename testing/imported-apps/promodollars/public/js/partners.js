(() => {
  'use strict';
  const at = id => document.getElementById(id);
  const box = at('calculator');
  if (!box) return;
  const locale = document.documentElement.lang;
  const t = (fr, en) => locale.startsWith('fr') ? fr : en;
  const currency = new Intl.NumberFormat(locale, {
    style: 'currency', currency: 'CAD', minimumFractionDigits: 0, maximumFractionDigits: 2
  });
  const money = cents => currency.format(cents / 100);
  const decimal = n => n.toLocaleString(locale, { maximumFractionDigits: 2 });
  const presets = Array.from(box.querySelectorAll('[data-credit]'));
  const visits = at('sim-visits');
  const open = at('sim-open');
  const builder = new URL(open.href);
  const guide = at('sim-guide');
  const initialGuide = guide.textContent;
  const expiry = at('sim-expiry');
  const rates = box.querySelector('.rates');
  const read = input => input.validity.valid ? Math.round(input.valueAsNumber * 100) : NaN;
  const capInput = at('sim-cap');
  const minInput = at('sim-minimum');
  const countInput = at('sim-count');
  const add = at('sim-add');

  // Same cent rounding and pass-wide cap as the counter. Replaying every
  // visit on edit makes it possible to change the first bill after the last.
  function calculate() {
    expiry.min = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
    const cap = read(capInput);
    const min = read(minInput);
    const quantity = countInput.valueAsNumber;
    const rate = Number(rates.querySelector(':checked').value);
    const validPass = Number.isSafeInteger(cap) && Number.isSafeInteger(min) &&
      countInput.validity.valid && expiry.validity.valid;
    const rows = Array.from(visits.children);
    const validBills = rows.every(row => row.querySelector('input').validity.valid);
    const valid = validPass && validBills;

    presets.forEach(button => {
      const d = button.dataset;
      const match = cap === d.credit * 100 && min === d.minimum * 100 && quantity === Number(d.count)
        && rate === Number(d.rate) && expiry.value === expiry.defaultValue;
      button.setAttribute('aria-pressed', String(match));
    });
    at('sim-cost').textContent = Number.isSafeInteger(cap)
      ? decimal(cap / 100) + (cap === 100 ? ' Promo Dollar' : ' Promo Dollars') : '—';
    at('sim-rule').textContent = validPass ? rate + t(' % par visite', '% per visit') + ' · ' +
      (min ? t('Dès ', 'Minimum ') + money(min) : t('Aucun minimum', 'No minimum')) : '';
    at('sim-budget').textContent = validPass ? money(cap * quantity) : '—';
    at('sim-budget-detail').textContent = validPass
      ? decimal(quantity) + ' × ' + money(cap) + t(' si toutes les passes sont utilisées en entier.', ' if every pass is used in full.') : '';

    if (validPass) {
      const url = new URL(builder);
      url.searchParams.set('offer', [cap, min, rate, quantity, expiry.value].join('-'));
      open.href = url.href;
      open.removeAttribute('aria-disabled');
    } else {
      open.removeAttribute('href');
      open.setAttribute('aria-disabled', 'true');
    }
    const invalid = box.querySelector('input:invalid');
    guide.textContent = invalid ? invalid.validationMessage : initialGuide;
    guide.classList.toggle('sim-error', !valid);

    let left = cap, purchases = 0;
    rows.forEach((row, i) => {
      const input = row.querySelector('input');
      const bill = read(input);
      const output = row.querySelector('output');
      const remove = row.querySelector('button');
      const title = t('Visite ', 'Visit ') + (i + 1);
      row.querySelector('span').textContent = title + ' ($)';
      if (remove) remove.setAttribute('aria-label', t('Retirer la visite ', 'Remove visit ') + (i + 1));
      if (!valid) { output.textContent = '—'; return; }
      purchases += bill;
      const discount = bill < min ? 0 : Math.min(left, Math.floor((bill * rate + 50) / 100));
      output.textContent = !left ? t('Crédit épuisé', 'No credit left')
        : bill < min ? t('Sous le minimum', 'Below minimum')
        : !discount ? t('Rabais nul', 'Rounds to zero')
        : '−' + money(discount);
      left -= discount;
    });
    const saved = cap - left;
    for (const [id, amount] of Object.entries({
      amount: purchases, discount: saved ? -saved : 0, due: purchases - saved, left
    })) at(id).textContent = valid ? money(amount) : '—';

    const meter = at('sim-meter');
    meter.hidden = !valid;
    if (valid) {
      meter.max = cap;
      meter.value = saved;
      meter.setAttribute('aria-valuetext', money(saved) + t(' sur ', ' of ') + money(cap));
    }
    add.disabled = !valid || left === 0;
    const next = Math.max(min, Math.ceil(left * 100 / rate));
    const hint = !valid ? t('Vérifiez les champs indiqués.', 'Check the highlighted fields.')
      : left === 0 ? t('Tout le crédit de la passe a été utilisé.', 'This pass is fully used.')
      : !saved && purchases < min ? t('Le minimum de ', 'The minimum of ') + money(min) +
        t(' s’applique à chaque visite.', ' applies to each visit.')
      : t('Un achat admissible de ', 'An eligible purchase of ') + money(next) +
        t(' suffirait pour utiliser le crédit restant.', ' would use the remaining credit.');
    at('sim-advice').textContent = hint;
  }

  function useExample(preset) {
    const d = preset.dataset;
    capInput.value = d.credit;
    minInput.value = d.minimum;
    countInput.value = d.count;
    expiry.value = expiry.defaultValue;
    rates.querySelector('input[value="' + d.rate + '"]').checked = true;
    while (visits.children.length > 1) visits.lastElementChild.remove();
    at('bill').value = d.bill;
    calculate();
  }
  presets.forEach(button => button.addEventListener('click', () => useExample(button)));
  at('sim-reset').addEventListener('click', () => useExample(presets[1]));
  add.addEventListener('click', () => {
    const row = visits.firstElementChild.cloneNode(true);
    const input = row.querySelector('input');
    input.removeAttribute('id');
    input.value = visits.lastElementChild.querySelector('input').value;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.addEventListener('click', () => {
      const previous = row.previousElementSibling;
      row.remove();
      calculate();
      previous.querySelector('input').focus();
    });
    row.append(remove);
    visits.append(row);
    calculate();
    input.focus();
    input.select();
  });
  box.addEventListener('input', calculate);
  window.addEventListener('pageshow', calculate);
  calculate();
})();
