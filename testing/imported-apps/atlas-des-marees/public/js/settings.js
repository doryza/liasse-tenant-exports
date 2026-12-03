(function() {
  const {settings,defaults,t,lang} = JSON.parse(document.getElementById('admin-data').textContent);
  const form = document.getElementById('setting-form');
  const select = document.getElementById('setting-key');
  const text = document.getElementById('setting-value');
  const image = document.getElementById('f_image_url');
  const reset = document.getElementById('reset-text');
  const status = document.getElementById('notice');
  function draw() {
    const key = select.value;
    const isImage = key.endsWith('_url');
    document.getElementById('setting-image').hidden = !isImage;
    document.getElementById('setting-text').hidden = isImage;
    reset.hidden = isImage;
    image.disabled = !isImage;
    text.disabled = isImage;
    text.value = isImage ? '' : settings[key] || defaults[key.slice(5,-(lang.length+1))] || '';
    image.value = isImage ? settings[key] || '' : '';
    status.textContent = '';
    window.atlasImagePreview();
  }
  async function save(restore) {
    const b = form.querySelector('[type=submit]');
    if (b.disabled) return;
    const key = select.value;
    const value = restore ? '' : key.endsWith('_url') ? image.value.trim() : text.value.trim();
    b.disabled = reset.disabled = select.disabled = true;
    status.textContent = t.working;
    try {
      await window.atlasRequest('api/admin/settings','PUT',{key,value});
      settings[key] = value;
      draw();
      status.textContent = restore ? t.reset_done : t.saved;
    } catch (e) { status.textContent = e.message || t.problem; }
    finally { b.disabled = reset.disabled = select.disabled = false; }
  }
  select.addEventListener('change',draw);
  form.addEventListener('submit',e => { e.preventDefault(); save(false); });
  reset.addEventListener('click',() => save(true));
  draw();
})();