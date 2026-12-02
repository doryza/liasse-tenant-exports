window.PropertyAtlas = function({key,lang,onFailure}) {
  const figure = document.getElementById('atlas');
  const image = document.getElementById('preview-photo');
  const credit = document.getElementById('photo-credit');
  const empty = document.getElementById('map-empty');
  const canvas = document.getElementById('map');
  const initial = {lat:46.82444,lng:-71.22694};
  let map,point,token,geocoder,placeLib,selection=null,ready=false,loaded=false,broken=!key,timedOut=false,watchdog;
  function render() {
    const mapped = !!(selection && selection.coords);
    const live = !!map && mapped && ready && !broken;
    const pending = mapped && !live && !broken && !timedOut;
    figure.classList.toggle('live',live);
    figure.setAttribute('aria-busy',String(pending));
    image.hidden = !!selection;
    credit.hidden = image.hidden;
    empty.hidden = !selection || live || pending;
    canvas.setAttribute('aria-hidden',String(!live));
    canvas.inert = !live;
  }
  function fail() {
    clearTimeout(watchdog);
    broken = true;
    ready = false;
    render();
    onFailure();
  }
  function watch() {
    watchdog = setTimeout(()=>{
      timedOut = true;
      render();
    },9000);
  }
  function positionMap() {
    if (!map || broken) return;
    const current = selection;
    const coords = current && current.coords;
    if (point) point.setMap(null);
    point = null;
    google.maps.event.addListenerOnce(map,'idle',()=>{
      if (broken || selection!==current) return;
      google.maps.event.trigger(map,'resize');
    });
    map.setZoom(coords ? 19 : 17);
    map.setCenter(coords || initial);
    if (coords) point = new google.maps.Circle({map,center:coords,radius:2.6,strokeColor:'#FFFFFF',strokeWeight:2.5,fillColor:'#ED002B',fillOpacity:1,clickable:false});
  }
  function locate(value) {
    clearTimeout(watchdog);
    selection = value;
    ready = false;
    timedOut = false;
    render();
    if (selection && selection.coords && !broken) watch();
    try { positionMap(); } catch (err) { fail(); }
  }
  function init() {
    try {
      if (broken) return;
      map = new google.maps.Map(canvas,{center:initial,zoom:17,mapTypeId:'satellite',tilt:0,heading:0,disableDefaultUI:true,zoomControl:true,streetViewControl:false,keyboardShortcuts:true,gestureHandling:'cooperative',clickableIcons:false,mapTypeControl:false,rotateControl:false});
      map.addListener('tilesloaded',()=>{
        const coords = selection && selection.coords;
        if (!coords || broken || ready) return;
        const center = map.getCenter();
        if (!center || map.getZoom()!==19 || Math.abs(center.lat()-coords.lat)>1e-6 || Math.abs(center.lng()-coords.lng)>1e-6) return;
        ready = true;
        timedOut = false;
        clearTimeout(watchdog);
        render();
      });
      geocoder = new google.maps.Geocoder();
      loaded = true;
      google.maps.importLibrary('places').then(lib=>{placeLib=lib;}).catch(()=>{});
      if (selection && selection.coords) positionMap();
    } catch (err) { fail(); }
  }
  render();
  window.gm_authFailure = fail;
  window.valeurMapReady = init;
  if (key) {
    const script = document.createElement('script');
    script.src = 'https://maps.googleapis.com/maps/api/js?'+new URLSearchParams({key,language:lang,region:'CA',loading:'async',callback:'valeurMapReady',v:'quarterly'});
    script.async = true;
    script.onerror = fail;
    document.head.appendChild(script);
  }
  function bounded(promise) {
    let timer;
    return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('unavailable')),8000);})]).finally(()=>clearTimeout(timer));
  }
  async function suggestions(input) {
    if (!placeLib || broken) return [];
    if (!token) token = new placeLib.AutocompleteSessionToken();
    const result = await bounded(placeLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({input,sessionToken:token,language:lang,region:'ca',includedRegionCodes:['ca'],includedPrimaryTypes:['street_address','premise','subpremise'],locationRestriction:{north:62.7,south:44.9,east:-56.9,west:-79.9}}));
    return result.suggestions.map(s=>s.placePrediction).filter(Boolean).map(p=>({label:p.text.toString(),prediction:p})).filter(x=>/,\s*(QC|Québec|Quebec)(?:\s+[A-Z]\d[A-Z][\s-]?\d[A-Z]\d)?(?:,|$)/i.test(x.label));
  }
  function normalize(address,coords,components,partial) {
    const value = type=>components.find(c=>c.types.includes(type));
    const short = c=>c && (c.shortText || c.short_name);
    if (short(value('country'))!=='CA' || short(value('administrative_area_level_1'))!=='QC') throw new Error('outside');
    if (partial || !value('street_number') || !value('route') || !coords || !address) throw new Error('noResult');
    return {address,coords:{lat:coords.lat(),lng:coords.lng()},mode:'map'};
  }
  async function resolve(input,choice) {
    if (!loaded || broken) throw new Error('unavailable');
    if (choice && choice.prediction) {
      const p = choice.prediction.toPlace();
      token = null;
      await bounded(p.fetchFields({fields:['formattedAddress','addressComponents','location']}));
      return {selected:normalize(p.formattedAddress,p.location,p.addressComponents || [],false)};
    }
    if (choice && choice.result) return {selected:choice.result};
    const response = await bounded(geocoder.geocode({address:input,componentRestrictions:{country:'CA',administrativeArea:'QC'},region:'CA'}));
    const matches = [];
    let last = 'noResult';
    for (const r of response.results || []) {
      try {
        const result = normalize(r.formatted_address,r.geometry.location,r.address_components,r.partial_match);
        matches.push({label:result.address,result});
      } catch (err) { last=err.message; }
    }
    if (!matches.length) throw new Error(last);
    token = null;
    return matches.length===1 ? {selected:matches[0].result} : {choices:matches};
  }
  function resetSession() { token=null; }
  return {suggestions,resolve,locate,resetSession};
};