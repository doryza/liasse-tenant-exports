(() => {
  const form = document.getElementById('order-form');
  if (!form) return;
  const q = form.elements.quantity;
  const minus = document.getElementById('minus');
  const plus = document.getElementById('plus');
  const submit = form.querySelector('.issue');
  const words = JSON.parse(form.dataset.words);
  const rows = document.getElementById('split-rows');
  const template = document.getElementById('envelope-row');
  const err = document.getElementById('quantity-error');
  const note = document.getElementById('remainder');
  const unit = Number(form.elements.quoted_cents.value);
  let submitted = false;
  function money(cents) {
    return '$'+Math.floor(cents/100).toLocaleString('en-CA')+'.'+String(cents%100).padStart(2,'0');
  }
  function render() {
    const quantity = Number(q.value);
    const valid = /^\d+$/.test(q.value) && Number.isSafeInteger(quantity) && quantity>=1 && quantity<=10000;
    const count = Number(form.elements.envelope_count.value);
    q.setCustomValidity(valid ? '' : words.invalid);
    q.setAttribute('aria-invalid',String(!valid));
    err.hidden = valid;
    submit.disabled = !valid;
    minus.disabled = valid && quantity===1;
    plus.disabled = valid && quantity===10000;
    rows.replaceChildren();
    form.querySelector('.calculation').hidden = !valid;
    if (!valid) {
      note.textContent = words.empty;
      return;
    }
    const total = quantity*unit;
    const rem = total%count;
    document.getElementById('calc').textContent = quantity+' '+(quantity===1 ? words.pack : words.packs)+' × '+money(unit);
    document.getElementById('proof-total').textContent = money(total);
    const fragment = document.createDocumentFragment();
    for (let i=0;i<count;i++) {
      const row = template.content.cloneNode(true);
      row.querySelector('.face b').textContent = String(i+1);
      row.querySelector('.row-name').textContent = words.envelope+' '+(i+1);
      row.querySelector('strong').textContent = money(Math.floor(total/count)+(i<rem ? 1 : 0));
      fragment.append(row);
    }
    rows.append(fragment);
    note.textContent = rem===0 ? words.equal : rem===1 ? words.one : words.many.replace('{n}',String(rem));
  }
  function step(by) {
    const value = /^\d+$/.test(q.value) ? Number(q.value)+by : 1;
    q.value = String(Math.max(1,Math.min(10000,value)));
    render();
  }
  minus.addEventListener('click',()=>step(-1));
  plus.addEventListener('click',()=>step(1));
  q.addEventListener('input',render);
  form.querySelectorAll('[name=envelope_count]').forEach(radio=>radio.addEventListener('change',render));
  form.addEventListener('submit',()=>{
    submitted = true;
    submit.disabled = true;
  });
  window.addEventListener('pageshow',event=>{
    if (event.persisted && submitted) {
      location.replace(new URL('.', document.baseURI).href);
      return;
    }
    render();
  });
  render();
})();