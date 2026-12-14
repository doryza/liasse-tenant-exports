(() => {
  const at = id => document.getElementById(id);
  const money = new Intl.NumberFormat(document.documentElement.lang, {
    style: 'currency', currency: 'CAD', minimumFractionDigits: 0, maximumFractionDigits: 2
  });
  function calculate() {
    const rate = Number(document.querySelector('[name="rate"]:checked').value);
    const subtotal = Number(at('bill').value);
    const discount = Math.min(50, Math.floor((subtotal * 100 * rate + 50) / 100) / 100);
    at('full-credit').hidden = discount !== 50;
    at('remaining-credit').hidden = discount === 50;
    for (const [id, amount] of Object.entries({
      subtotal, amount: subtotal, discount: -discount, due: subtotal - discount, left: 50 - discount
    })) at(id).textContent = money.format(amount);
  }
  at('calculator').addEventListener('input', calculate);
  calculate();
})();
