/* Owner console. Admin pages never get the platform SDK, so this is plain
   same-origin fetch; the admin cookie authenticates and the header satisfies
   the router's same-origin guard. */
(function () {
  var form = document.getElementById('copy-form');
  if (!form) return;
  var button = form.querySelector('button[type=submit]');
  var toast = form.querySelector('.toast');

  function say(text, bad) {
    toast.textContent = text;
    toast.classList.toggle('is-bad', !!bad);
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var values = {};
    Array.prototype.forEach.call(form.elements, function (el) { if (el.name) values[el.name] = el.value; });
    button.disabled = true;
    say(form.dataset.saving);
    fetch('api/admin/copy', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'liasse' },
      body: JSON.stringify({ values: values }),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (body) {
        if (!r.ok) throw new Error(body.error || form.dataset.error);
        say(form.dataset.saved);
      });
    }).catch(function (e) {
      say(e.message || form.dataset.error, true);
    }).then(function () { button.disabled = false; });
  });
})();
