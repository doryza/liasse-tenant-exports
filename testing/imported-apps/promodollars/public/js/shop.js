(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  const locale = document.documentElement.lang;
  const fr = locale === 'fr-CA';
  const lang = fr ? 'fr' : 'en';
  const t = (f, e) => (fr ? f : e);
  const money = (c) =>
    (c / 100).toLocaleString(locale, { style: 'currency', currency: 'CAD', minimumFractionDigits: 0 });
  const price = (c) => (c / 100).toLocaleString(locale) + ' Promo Dollars';
  const expiry = (o) =>
    new Date(o.expiresOn + 'T12:00:00Z').toLocaleDateString(locale, {
      timeZone: 'America/Toronto',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  const rate = (o) => o.rate + t(' %', '%');
  const create = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const review = el('review');
  const errors = {
    expired: t('Offre expirée', 'Expired'),
    used: t('Crédit épuisé', 'Fully used'),
    restored: t('Crédit retourné', 'Credit returned'),
    slow_down: t('Patientez une minute avant de réessayer.', 'Wait a minute and try again.'),
    invalid_grant: t(
      'La connexion a expiré. Recommencez la connexion.',
      'Your sign-in has expired. Please sign in again.'
    ),
    account_required: t(
      'Connectez-vous à nouveau avec votre compte Command.Restaurant.',
      'Sign in again with your Command.Restaurant account.'
    ),
    insufficient_balance: t(
      'Votre solde disponible est insuffisant.',
      'Your available balance is too low for this exchange.'
    ),
    already_exchanged: t('Retrouvez cette passe dans Mes passes.', 'This offer is already in My passes.'),
    offer_paused: t('Cette offre est en pause.', 'This offer has been paused.'),
    sold_out: t('Toutes les passes ont été émises.', 'This offer has sold out.'),
    offline: t(
      'Impossible de vérifier la boutique. Actualisez la page pour consulter vos passes avant de réessayer.',
      'We couldn’t reach the shop. Refresh to check your passes before trying again.'
    ),
  };
  errors.invalid_code = errors.invalid_grant;
  let data;
  let owned = false;
  let generation = 0;
  let confirming = false;
  let busy = false;

  async function api(action, body) {
    const result = await fetch('api/shop/' + action + '?lang=' + lang, {
      method: body ? 'POST' : 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Promo-Shop': '1' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = await result.json();
    if (!result.ok) throw new Error(payload.error);
    return payload;
  }
  function notice(message) {
    el('notice').textContent = message;
    el('notice').hidden = false;
    el('notice').focus();
  }
  function clear() {
    generation++;
    data = null;
    review.close();
    el('confirm').onclick = null;
    for (const id of ['available', 'pending', 'cards', 'summary', 'count', 'notice'])
      el(id).replaceChildren();
    for (const id of ['shop', 'notice', 'member', 'sign-out']) el(id).hidden = true;
    el('guest').hidden = el('sign-in').hidden = false;
  }
  async function load() {
    clear();
    const version = generation;
    el('checking').hidden = false;
    try {
      const catalog = await api('catalog');
      if (generation !== version) return;
      data = catalog;
      el('guest').hidden = el('sign-in').hidden = data.signedIn;
      el('sign-out').hidden = el('mine').hidden = el('member').hidden = !data.signedIn;
      el('verify').hidden = !data.signedIn || data.canExchange;
      if (data.signedIn) {
        el('available').textContent = money(Math.max(0, data.availableCents));
        el('pending').textContent = money(data.pendingCents) + t(' en attente', ' pending');
        el('count').textContent = data.passes.length;
      } else owned = false;
      el('shop').hidden = false;
      render();
    } catch (error) {
      if (version === generation) notice(errors[error.message] || errors.offline);
    } finally {
      if (version === generation) el('checking').hidden = true;
    }
  }
  function fact(label, value) {
    const row = create('div', null, 'fact');
    row.append(create('span', label), create('b', value));
    return row;
  }
  function details(o, element) {
    element.append(
      create('p', o.location, 'location'),
      fact(t('Par visite', 'Per visit'), rate(o)),
      fact(t('Achat minimal', 'Minimum purchase'), money(o.minimumCents)),
      fact(t('Valide jusqu’au', 'Valid through'), expiry(o))
    );
    if (o.terms) element.append(create('p', o.terms, 'restrictions'));
  }
  function confirmOffer(o) {
    const summary = el('summary');
    summary.replaceChildren(create('h3', o.name));
    details(o, summary);
    summary.append(
      fact(t('Coût', 'Cost'), price(o.capCents)),
      fact(t('Solde après échange', 'Balance after exchange'), money(data.availableCents - o.capCents))
    );
    const spend = Math.max(o.minimumCents, Math.ceil((o.capCents * 100) / o.rate));
    summary.append(
      create(
        'p',
        t(
          `Économisez jusqu’à ${money(
            o.capCents
          )} au total. Pour tout utiliser en une visite, prévoyez ${money(
            spend
          )} d’achats admissibles avant taxes. Échéance à la fin de la journée, heure de Toronto.`,
          `Save up to ${money(o.capCents)} in total. To use it all in one visit, spend ${money(
            spend
          )} on eligible items before tax. The pass expires at the end of the day in Toronto.`
        )
      )
    );
    const confirm = el('confirm');
    const requestId = crypto.randomUUID();
    confirm.textContent = t('Échanger ', 'Exchange ') + price(o.capCents);
    confirm.onclick = async () => {
      if (confirming) return;
      confirming = confirm.disabled = el('cancel').disabled = true;
      try {
        await api('exchange', { offerId: o.id, requestId });
        owned = true;
        await load();
        el('mine').focus();
      } catch (error) {
        if (error.message === 'already_exchanged') owned = true;
        await load();
        notice(errors[error.message] || errors.offline);
      } finally {
        confirming = confirm.disabled = el('cancel').disabled = false;
      }
    };
    review.showModal();
  }
  function passActions(pass, article) {
    if (pass.status !== 'active') {
      article.append(create('b', errors[pass.status] || t('Invalide', 'Unavailable')));
      return;
    }
    const qr = create('img', null, 'qr');
    qr.alt = t('Code de la passe', 'Pass code');
    qr.hidden = true;
    article.append(qr, create('code', pass.code.match(/.{1,4}/g).join(' ')));
    api('pass', { passId: pass.id, provider: 'qr' })
      .then((result) => {
        if (article.isConnected && result.url.startsWith('data:image/png;base64,')) {
          qr.src = result.url;
          qr.hidden = false;
        }
      })
      .catch(() => {}); // The text code also works at the counter.
    for (const provider of ['apple', 'google']) {
      if (!data[provider + 'Ready']) continue;
      const button = create(
        'button',
        t('Ajouter à ', 'Add to ') + (provider === 'apple' ? 'Apple Wallet' : 'Google Wallet')
      );
      button.onclick = async () => {
        button.disabled = true;
        try {
          const saved = await api('pass', { passId: pass.id, provider });
          const url = new URL(saved.url);
          if (!['https://command.restaurant', 'https://pay.google.com'].includes(url.origin)) throw Error();
          if (article.isConnected) window.location.assign(url.href);
        } catch (error) {
          notice(errors[error.message] || errors.offline);
        } finally {
          button.disabled = false;
        }
      };
      article.append(button);
    }
  }
  function tile(o, pass) {
    const article = create('article', null, 'tile');
    const brand = create('div', null, 'brand');
    brand.style.backgroundColor = o.color;
    const name = create('h3', o.name);
    if (o.logoUrl && /^\/wallet\/promo\/partner-logo\/[0-9a-f-]+\.png$/i.test(o.logoUrl)) {
      const logo = create('img');
      logo.alt = '';
      logo.src = 'https://order.command.restaurant' + o.logoUrl;
      brand.append(logo);
    }
    brand.append(
      name,
      create('small', pass ? t('Crédit restant', 'Credit remaining') : t('Économisez jusqu’à', 'Save up to')),
      create('strong', money(pass ? (pass.status === 'active' ? pass.remainingCents : 0) : o.capCents))
    );
    if (!pass && o.rate === 50) {
      brand.append(create('span', t('✦ Jusqu’à 50 % par visite', '✦ Up to 50% off per visit'), 'top-rate'));
    }
    article.append(brand);
    details(o, article);
    if (pass) passActions(pass, article);
    else {
      article.append(
        fact(t('Passes disponibles', 'Passes available'), o.quantity - o.issued),
        fact(t('Coût', 'Cost'), price(o.capCents))
      );
      if (!data.signedIn) {
        const link = create('a', t('Continuer avec Command', 'Continue with Command'), 'button');
        link.href = el('sign-in').href;
        article.append(link);
      } else {
        const button = create('button', t('Examiner l’échange', 'Review exchange') + ' →');
        if (!data.canExchange || data.availableCents < o.capCents) {
          button.disabled = true;
          button.textContent = data.canExchange
            ? t('Solde insuffisant', 'Insufficient balance')
            : t('Vérifiez votre compte', 'Verify your account');
        }
        button.onclick = () => confirmOffer(o);
        article.append(button);
      }
    }
    return article;
  }
  function render() {
    if (!data) return;
    el('browse').setAttribute('aria-pressed', String(!owned));
    el('mine').setAttribute('aria-pressed', String(owned));
    document.querySelector('.filters').hidden = owned || !data.offers.length;
    el('affordable').hidden = !data.signedIn;
    const cards = el('cards');
    cards.replaceChildren();
    if (owned) {
      for (const pass of data.passes) cards.append(tile(pass.offer, pass));
    } else {
      const normalize = (x) =>
        x
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
      const search = normalize(el('filter').value.trim());
      for (const o of data.offers) {
        if (data.signedIn && el('within').checked && data.availableCents < o.capCents) continue;
        if (normalize(o.name + ' ' + o.location).includes(search)) cards.append(tile(o));
      }
    }
    el('empty').hidden = !!cards.childElementCount;
    const filtered = !owned && data.offers.length > 0;
    el('reset').hidden = !filtered;
    el('learn').hidden = filtered;
    el('empty-title').textContent = owned
      ? t('Aucune passe pour le moment', 'No passes yet')
      : filtered
      ? t('Aucun résultat', 'No matching offers')
      : t('Aucune offre disponible pour le moment', 'No offers available right now');
    el('empty-body').textContent = owned
      ? t(
          'Vos passes apparaîtront ici après chaque échange.',
          'Your passes will appear here after an exchange.'
        )
      : filtered
      ? t('Essayez une autre ville ou un autre commerce.', 'Try another city or business.')
      : t(
          'Les nouvelles offres apparaîtront ici dès leur publication. Vous pouvez toujours consulter votre solde et vos passes.',
          'New offers will appear here as businesses publish them. You can still check your balance and any passes you already have.'
        );
  }
  el('filter').oninput = el('within').onchange = render;
  el('reset').onclick = () => {
    el('filter').value = '';
    el('within').checked = false;
    render();
  };
  el('mine').onclick = () => {
    owned = true;
    render();
  };
  el('browse').onclick = () => {
    owned = false;
    render();
  };
  el('cancel').onclick = () => review.close();
  review.oncancel = (event) => {
    if (confirming) event.preventDefault();
  };
  el('sign-out').onclick = async () => {
    clear();
    busy = true;
    try {
      await api('logout', {});
      await load();
    } catch {
      notice(errors.offline);
    } finally {
      busy = false;
    }
  };
  window.addEventListener('pagehide', clear);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) load();
  });
  document.addEventListener('visibilitychange', () => {
    if (busy || confirming) return;
    if (document.hidden) clear();
    else load();
  });
  async function start() {
    const code = new URLSearchParams(location.hash.slice(1)).get('code');
    if (!code) return load();
    history.replaceState(null, '', location.pathname + location.search);
    busy = true;
    try {
      await api('token', { code });
      await load();
    } catch (e) {
      await load();
      notice(errors[e.message] || errors.offline);
    } finally {
      busy = false;
    }
  }
  start();
})();
