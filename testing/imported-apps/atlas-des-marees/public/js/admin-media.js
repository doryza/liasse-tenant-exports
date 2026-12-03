(function() {
  const config = JSON.parse(document.getElementById('admin-data').textContent);
  const t = config.t;
  async function request(path,method,body,timeout) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(),timeout || 18000);
    try {
      const response = await fetch(path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:'application/json'},body:body === undefined ? undefined : JSON.stringify(body),signal:controller.signal});
      let result;
      try { result = await response.json(); } catch (e) { throw new Error(t.read_fail); }
      if (!response.ok) throw new Error(result.error || t.problem);
      return result;
    } catch (e) {
      if (e.name === 'AbortError' || e instanceof TypeError) throw new Error(t.problem);
      throw e;
    } finally { clearTimeout(timer); }
  }
  window.atlasRequest = request;
  const field = document.getElementById('f_image_url');
  const tools = document.querySelector('.image-tools');
  if (!field || !tools) return;
  const photo = tools.querySelector('.image-preview');
  const message = tools.querySelector('.image-message');
  const file = tools.querySelector('[data-file]');
  const generate = tools.querySelector('[data-generate]');
  const form = field.form;
  let pending = false;
  let epoch = 0;
  function refresh() {
    epoch++;
    message.textContent = '';
    photo.hidden = !/^https:\/\//.test(field.value);
    if (!photo.hidden) photo.src = field.value;
    else photo.removeAttribute('src');
  }
  window.atlasImagePreview = refresh;
  field.addEventListener('input',refresh);
  async function run(action) {
    if (pending) return;
    const ticket = epoch;
    pending = true;
    file.disabled = true;
    generate.disabled = true;
    const save = form.querySelector('button[type=submit]');
    save.disabled = true;
    message.textContent = t.working;
    try {
      const data = await action();
      if (ticket !== epoch) return;
      if (!data.imageUrl) throw new Error(t.media_down);
      field.value = data.imageUrl;
      refresh();
      message.textContent = t.image_ready;
    } catch (e) { if (ticket === epoch) message.textContent = e.message || t.media_down; }
    finally {
      pending = false;
      file.disabled = false;
      generate.disabled = false;
      save.disabled = false;
      file.value = '';
    }
  }
  async function resize(blob) {
    if (!blob || !['image/jpeg','image/png','image/webp'].includes(blob.type) || blob.size > 8*1024*1024) throw new Error(t.file_bad);
    const url = URL.createObjectURL(blob);
    try {
      const pic = new Image();
      pic.src = url;
      await pic.decode();
      const scale = Math.min(1,1500/Math.max(pic.width,pic.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1,Math.round(pic.width*scale));
      canvas.height = Math.max(1,Math.round(pic.height*scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#F7F4EB';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(pic,0,0,canvas.width,canvas.height);
      return canvas.toDataURL('image/jpeg',.83);
    } finally { URL.revokeObjectURL(url); }
  }
  file.addEventListener('change',() => {
    const blob = file.files[0];
    if (blob) run(async () => request('api/admin/upload','POST',{data:await resize(blob)},45000));
  });
  generate.addEventListener('click',() => {
    const prompt = tools.querySelector('[data-prompt]').value.trim();
    if (prompt.length < 8) { message.textContent = t.prompt_bad; return; }
    run(() => request('api/admin/generate-image','POST',{prompt},120000));
  });
})();