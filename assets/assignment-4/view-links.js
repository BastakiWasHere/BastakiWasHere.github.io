const UAEViewLinks = (() => {
  const latitudeLimit = 85.051128;

  function readPosition(params) {
    const bounds = [['lat', -latitudeLimit, latitudeLimit], ['lon', -180, 180], ['z', 4, 19]];
    const values = bounds.map(([key, min, max]) => {
      const raw = params.get(key);
      if (!raw?.trim()) return NaN;
      const value = Number(raw);
      return value >= min && value <= max ? value : NaN;
    });
    if (!values.every(Number.isFinite)) return null;
    const [lat, lon, zoom] = values;
    return {center:[lat, lon], zoom};
  }

  function writePosition(params, map) {
    const {lat, lng} = map.wrapLatLng(map.getCenter());
    params.set('lat', Math.max(-latitudeLimit, Math.min(latitudeLimit, lat)).toFixed(6));
    params.set('lon', lng.toFixed(6));
    params.set('z', String(map.getZoom()));
  }

  function bindCopy(button, status, input, makeURL) {
    button.addEventListener('click', async () => {
      const url = makeURL();
      const local = url.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      const note = local ? ' This preview link works on this device. Share links from the published site.' : '';
      try {
        await navigator.clipboard.writeText(url.href);
        input.hidden = true;
        status.textContent = 'View link copied.' + note;
      } catch {
        input.value = url.href;
        input.hidden = false;
        input.focus();
        input.select();
        status.textContent = 'Copy the selected link.' + note;
      }
    });
  }

  return {readPosition, writePosition, bindCopy};
})();
