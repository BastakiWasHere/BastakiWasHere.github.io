(() => {
  const $ = id => document.getElementById(id);
  const mapElement = $('map');
  if (!window.UAE_ATLAS || !window.L) {
    $('scope-text').textContent = 'The map could not load. The article and data downloads are still available.';
    return;
  }
  const { places, summary } = window.UAE_ATLAS;
  const formatter = new Intl.NumberFormat('en-AE');
  const count = n => formatter.format(n);
  const wholeCountry = L.latLngBounds([22.55, 51.35], [26.25, 56.5]);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const selectedColor = '#a0622a';
  const pointView = $('point-view');
  const basemap = $('basemap');

  function isDateGroup(place) {
    return place.emirateCode === '01' && place.featureCode === 'PPLX' && place.modifiedDate === '2024-03-14';
  }

  const recordSets = {
    all:{
      label:'All populated-place records', includes:() => true,
      comparison:'Abu Dhabi leads when neighborhood sections are included. Try PPL only.'
    },
    ppl:{
      label:'PPL only', includes:place => place.featureCode === 'PPL',
      comparison:'Sharjah now has the higher share. This view leaves out neighborhood sections.'
    },
    'without-pplx':{
      label:'Without neighborhood sections', includes:place => place.featureCode !== 'PPLX',
      comparison:'Sharjah leads when all PPLX sections are excluded. Other populated-place codes still count.'
    },
    'without-cohort':{
      label:'Without the March 14 group', includes:place => !isDateGroup(place),
      comparison:'Abu Dhabi still leads after removing only its March 14, 2024 neighborhood-section group.'
    }
  };

  const storedNames = new Map(places.map(place => [
    place.id, new Set([place.name, ...place.aliases].map(name => name.normalize('NFC').trim()).filter(Boolean)).size
  ]));
  const pointStyles = {
    coverage:{
      group:place => place.hasArabic ? 0 : 1,
      keys:[
        {label:'Arabic-script label recorded', color:'#175c52', filled:true},
        {label:'Arabic-script label missing', color:'#8b4f35', filled:false}
      ],
      note:'A missing label means the name fields in this GeoNames snapshot have no Arabic-script entry for that ID.'
    },
    date:{
      group:place => isDateGroup(place) ? 0 : 1,
      keys:[
        {label:'Abu Dhabi section · March 14, 2024', color:'#a45b19', filled:true},
        {label:'Other records in this view', color:'#666a66', filled:false}
      ],
      note:'Highlights Abu Dhabi neighborhood sections (PPLX) with this last-modified date. All counts follow the current filters.'
    },
    names:{
      group:place => {
        const total = storedNames.get(place.id);
        return total >= 5 ? 0 : total >= 2 ? 1 : 2;
      },
      keys:[
        {label:'5 or more stored forms', color:'#263b62', filled:true, large:true},
        {label:'2 to 4 stored forms', color:'#247567', filled:true},
        {label:'1 stored form', color:'#666a66', filled:false}
      ],
      note:'Distinct primary and alternate labels, including spelling variants and names in different scripts. Larger dots mark five or more forms.'
    }
  };
  const countIds = ['present-count','missing-count','view-extra-count'];
  const dominanceKeys = [
    {label:'More neighborhood sections (PPLX)', color:'#a45b19', filled:true},
    {label:'More populated places (PPL)', color:'#175c52', filled:true},
    {label:'Equal counts', color:'#686868', filled:false, dashed:true}
  ];
  const gridSize = .125;

  // Match labels from the snapshot. Keep raw strings for display and source checks.
  function searchKey(value) {
    return value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/[\u0640\u200c\u200d]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  const index = places.map(place => ({
    place,
    labels: [...new Set([place.name, place.asciiName, ...place.aliases].map(searchKey).filter(Boolean))]
  }));
  const query = $('query');
  const scope = $('scope');
  const emirate = $('emirate');
  const results = $('results');
  const status = $('search-status');
  const more = $('more-results');
  const recordDetail = $('record-detail');
  const comparisonButton = $('compare');
  const comparisonPanel = $('comparison-panel');
  const comparisonScopeButtons = [...comparisonPanel.querySelectorAll('[data-comparison-scope]')];
  const comparisonCodes = new Set(['01', '06']);
  const comparisonRegions = summary.byEmirate.filter(region => comparisonCodes.has(region.code));
  const referencePlaces = window.UAE_REFERENCE_PLACES ?? [];
  const referenceToggle = $('reference-toggle');
  const referenceRegister = $('reference-register');
  const pinsById = new Map();
  const referencePins = new Map();
  const points = L.layerGroup();
  const grid = L.layerGroup();
  const focusPoints = L.layerGroup();
  const gridSelect = $('grid-cell');
  const gridSquares = new Map();
  const referenceLayer = referencePlaces.length && referenceToggle && referenceRegister && L.markerClusterGroup({
    maxClusterRadius:36,
    disableClusteringAtZoom:13,
    showCoverageOnHover:false,
    animate:false,
    iconCreateFunction:cluster => {
      const total = cluster.getChildCount();
      return L.divIcon({
        className:'reference-cluster',
        html:`<span class="sr-only">Zoom to </span><span class="reference-cluster-count">${total}</span><span class="sr-only"> reference places</span>`,
        iconSize:[30,30]
      });
    }
  });
  let visible = [];
  let hits = [];
  let selected = null;
  let limit = 6;

  emirate.add(new Option('Abu Dhabi + Sharjah', 'comparison'));
  for (const region of summary.byEmirate) {
    emirate.add(new Option(region.name, region.code));
  }

  const map = L.map(mapElement, { renderer:L.canvas({tolerance:3}), scrollWheelZoom:false, minZoom:4, maxZoom:19, zoomSnap:.25 });
  const outlinePane = map.createPane('outline-context');
  outlinePane.style.zIndex = '190';
  outlinePane.style.pointerEvents = 'none';
  L.geoJSON(window.UAE_OUTLINE, {
    pane:'outline-context',
    interactive:false,
    attribution:'<a href="https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2">Natural Earth</a>',
    style: feature => ({
      color:'#9c998e',
      weight:1,
      fillColor:feature.properties.code === 'ARE' ? '#faf2e2' : '#e3ded2',
      fillOpacity:1
    })
  }).addTo(map);
  const tiles = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    maxZoom:19, maxNativeZoom:16,
    attribution:'<a href="https://www.arcgis.com/home/item.html?id=8b3d38c0819547faa83f7b7aca80bd76">Esri</a>, HERE, Garmin, OpenStreetMap contributors, GIS User Community'
  });
  const streetLabels = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
    maxZoom:19, maxNativeZoom:16
  });
  const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom:19,
    attribution:'<a href="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer">Esri</a>, Vantor, Earthstar Geographics, and the GIS User Community'
  });
  let receivedTile = false;
  for (const [layer, key] of [[tiles,'light'], [satellite,'satellite']]) {
    layer.on('tileload', () => {
      if (basemap.value === key) {
        receivedTile = true;
        $('tile-note').hidden = true;
      }
    });
    layer.on('tileerror', () => {
      if (basemap.value === key && !receivedTile) $('tile-note').hidden = false;
    });
  }

  function drawBasemap() {
    receivedTile = false;
    $('tile-note').hidden = true;
    if (basemap.value === 'satellite') {
      tiles.remove();
      streetLabels.remove();
      satellite.addTo(map);
    } else if (basemap.value === 'light') {
      satellite.remove();
      tiles.addTo(map);
      streetLabels.addTo(map);
    } else {
      satellite.remove();
      tiles.remove();
      streetLabels.remove();
    }
  }
  basemap.addEventListener('change', () => {
    drawBasemap();
    for (const {place} of visible) pinsById.get(place.id)?.setStyle(pinStyle(place, place.id === selected?.id));
  });
  L.control.scale({ imperial:false }).addTo(map);
  points.addTo(map);
  grid.addTo(map);
  focusPoints.addTo(map);

  function describe(place, headingTag = 'h4') {
    const block = document.createElement('div');
    block.className = 'record';
    const heading = document.createElement(headingTag);
    heading.dir = 'auto';
    heading.textContent = place.name;
    const meta = document.createElement('p');
    meta.textContent = `${place.featureLabel} (${place.featureCode}) · ${place.emirate}`;
    const names = document.createElement('p');
    names.className = 'record-names';
    const displayNames = place.arabicNames.slice(0, 2);
    if (displayNames.length) {
      const prefix = document.createTextNode('Recorded in Arabic script: ');
      names.append(prefix);
      for (const [i, label] of displayNames.entries()) {
        if (i) names.append(document.createTextNode(' · '));
        const token = document.createElement('bdi');
        token.lang = 'ar';
        token.dir = 'rtl';
        token.textContent = label;
        names.append(token);
      }
    } else {
      names.textContent = 'No Arabic-script label in this snapshot.';
    }
    const source = document.createElement('a');
    source.href = place.sourceUrl;
    source.target = '_blank';
    source.rel = 'noopener';
    source.textContent = `GeoNames record ${place.id} ↗`;
    block.append(heading, meta);
    if (pointView.value !== 'coverage') {
      const metric = document.createElement('p');
      if (pointView.value === 'dominant') {
        metric.textContent = 'Selected GeoNames record';
      } else if (pointView.value === 'date') {
        metric.textContent = `Last modified ${place.modifiedDate || 'date unavailable'}`;
      } else {
        const total = storedNames.get(place.id);
        metric.textContent = `${total} distinct stored ${total === 1 ? 'form' : 'forms'}`;
      }
      block.append(metric);
    }
    block.append(names);
    const otherNames = [...new Set([...place.arabicNames, ...place.aliases])].filter(label => label !== place.name && !displayNames.includes(label));
    if (otherNames.length) {
      const alternatives = document.createElement('details');
      const label = document.createElement('summary');
      label.textContent = 'Other recorded spellings';
      const list = document.createElement('p');
      list.className = 'record-names';
      for (const [i, name] of otherNames.entries()) {
        if (i) list.append(document.createTextNode(' · '));
        const spelling = document.createElement('bdi');
        spelling.textContent = name;
        list.append(spelling);
      }
      alternatives.append(label, list);
      block.append(alternatives);
    }
    const area = document.createElement('a');
    const areaView = new URLSearchParams({
      lang:'en', lat:place.lat.toFixed(6), lon:place.lon.toFixed(6), z:'15', m:'w'
    });
    area.href = `https://wikimapia.org/#${areaView}`;
    area.target = '_blank';
    area.rel = 'noopener';
    area.textContent = 'Wikimapia area ↗';
    area.setAttribute('aria-label', `Explore the area around ${place.name} in Wikimapia (new tab)`);
    const hexArea = document.createElement('a');
    const hexURL = new URL('uae-feature-hex-map.html', location.href);
    hexURL.search = new URLSearchParams({lat:place.lat, lon:place.lon, z:Math.max(map.getZoom(), 12)});
    hexArea.href = hexURL;
    hexArea.textContent = 'Open this place in the hex map';
    const links = document.createElement('div');
    links.className = 'record-links';
    links.append(source, area, hexArea);
    names.after(links);
    return block;
  }

  function inRegion(place, region) {
    return region === 'all' || region === place.emirateCode ||
      (region === 'comparison' && comparisonCodes.has(place.emirateCode));
  }

  function referenceLink(label, url) {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = label + ' ↗';
    return link;
  }

  function referenceNames(place) {
    return [place.name, place.arabic, ...(place.aliases ?? [])];
  }

  function referenceCard(place) {
    const block = document.createElement('div');
    block.className = 'record reference-popup';
    const heading = document.createElement('h4');
    heading.textContent = place.name;
    const subtitle = document.createElement('p');
    subtitle.className = 'reference-kind';
    subtitle.textContent = `${place.kind || 'Reference place'} · ${place.emirate}`;
    const arabic = document.createElement('bdi');
    arabic.lang = 'ar';
    arabic.dir = 'rtl';
    arabic.textContent = place.arabic;
    const date = document.createElement('p');
    date.className = 'reference-source-date';
    date.textContent = `Source date: ${place.sourceDate}`;
    const note = document.createElement('p');
    note.textContent = place.checkNote;
    const evidence = document.createElement('details');
    const headingEvidence = document.createElement('summary');
    headingEvidence.textContent = 'Verification notes';
    evidence.append(headingEvidence, date, note);
    if (place.aliases?.length) {
      const aliases = document.createElement('p');
      aliases.textContent = `Also recorded as ${place.aliases.join(' and ')}. `;
      if (place.aliasSourceUrl) aliases.append(referenceLink('Spelling in Living in Ras Al Khaimah', place.aliasSourceUrl));
      evidence.append(aliases);
    }
    const links = document.createElement('div');
    links.className = 'record-links';
    links.append(
      referenceLink(place.sourceName, place.sourceUrl),
      referenceLink(place.locationSourceName, place.locationSourceUrl)
    );
    if (place.reportUrl) links.append(referenceLink('Wynn’s opening update', place.reportUrl));
    block.append(heading, subtitle, arabic, document.createElement('br'));
    if (place.status) {
      const statusLine = document.createElement('p');
      statusLine.textContent = place.status;
      block.append(statusLine);
    }
    block.append(links, evidence);
    return block;
  }

  function drawReferenceLayer() {
    if (!referenceLayer) return;
    const enabled = referenceToggle.getAttribute('aria-pressed') === 'true';
    const legend = $('reference-legend');
    legend.hidden = !enabled;
    referencePins.clear();
    referenceLayer.clearLayers();
    if (!enabled) {
      referenceLayer.remove();
      return;
    }
    const shown = referencePlaces.filter(place => inRegion(place, emirate.value));
    $('reference-count').textContent = count(shown.length);
    for (const place of shown) {
      const marker = L.marker([place.lat, place.lon], {
        title:`${place.name} · reference place`,
        alt:place.name,
        icon:L.divIcon({
          className:'reference-marker', html:'<span class="reference-symbol" aria-hidden="true"></span>',
          iconSize:[24,24], iconAnchor:[12,12], popupAnchor:[0,-8]
        })
      }).bindPopup(() => referenceCard(place), {maxWidth:285, maxHeight:240});
      marker.on('add', () => marker.getElement()?.setAttribute('aria-label', `${place.name}, reference place`));
      referencePins.set(place, marker);
    }
    referenceLayer.addLayers([...referencePins.values()]).addTo(map);
  }

  function openReferencePlace(place) {
    referenceToggle.setAttribute('aria-pressed', 'true');
    if (!inRegion(place, emirate.value)) {
      emirate.value = place.emirateCode;
      drawMarkers();
      runSearch();
    } else {
      drawReferenceLayer();
    }
    mapElement.scrollIntoView({block:'center',behavior:reducedMotion.matches ? 'instant' : 'smooth'});
    map.setView([place.lat, place.lon], Math.max(map.getZoom(), 13), {animate:false});
    const marker = referencePins.get(place);
    marker.openPopup();
    marker.getElement()?.focus({preventScroll:true});
  }

  function renderReferenceRegister() {
    if (!referenceLayer) return;
    referenceToggle.hidden = false;
    referenceRegister.hidden = false;
    const groups = new Map();
    for (const place of referencePlaces) {
      const region = groups.get(place.emirate) ?? [];
      region.push(place);
      groups.set(place.emirate, region);
    }
    $('reference-register-count').textContent = `${count(referencePlaces.length)} across ${count(groups.size)} emirates`;
    const directory = [];
    for (const [region, group] of groups) {
      const section = document.createElement('section');
      section.className = 'reference-group';
      const heading = document.createElement('h3');
      heading.textContent = region;
      const list = document.createElement('ul');
      list.className = 'reference-cards';
      const entries = [];
      for (const place of group) {
        const row = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = place.name;
        button.addEventListener('click', () => openReferencePlace(place));
        const labels = document.createElement('p');
        const arabic = document.createElement('bdi');
        arabic.lang = 'ar';
        arabic.dir = 'rtl';
        arabic.textContent = place.arabic;
        labels.append(arabic, document.createTextNode(' · '),
          referenceLink(place.sourceName, place.sourceUrl));
        row.append(button, labels);
        list.append(row);
        const nameKeys = [...referenceNames(place), place.emirate, place.kind ?? ''].map(searchKey);
        entries.push({row, nameKeys});
      }
      section.append(heading,list);
      $('reference-list').append(section);
      directory.push({section, entries});
    }
    const field = $('reference-query');
    function filterDirectory() {
      const key = searchKey(field.value);
      let matches = 0;
      for (const {section, entries} of directory) {
        let visibleCount = 0;
        for (const {row, nameKeys} of entries) {
          const found = nameKeys.some(name => name.includes(key));
          row.hidden = !found;
          if (found) visibleCount += 1;
        }
        section.hidden = visibleCount === 0;
        matches += visibleCount;
      }
      $('reference-search-count').textContent = matches
        ? `${count(matches)} ${matches === 1 ? 'place' : 'places'}`
        : 'No matching reference places.';
    }
    field.addEventListener('input', filterDirectory);
    filterDirectory();
  }

  function offerReferenceMatch(key) {
    if (!referenceLayer) return false;
    const match = referencePlaces.find(place => inRegion(place, emirate.value) &&
      referenceNames(place).some(name => searchKey(name) === key));
    if (!match) return false;
    status.textContent = 'No matching GeoNames record in this view. The local reference layer has a matching place.';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quiet-button reference-browse';
    button.textContent = `Open reference place · ${match.name}`;
    button.addEventListener('click', () => openReferencePlace(match));
    recordDetail.append(button);
    return true;
  }

  function overviewMarkerSize(place) {
    const radius = map.getZoom() >= 10 ? 4 : map.getZoom() >= 8 ? 3.4 : 2.6;
    return pointView.value === 'names' && storedNames.get(place.id) >= 5 ? radius + 1.4 : radius;
  }

  function pinStyle(place, active = false) {
    const view = pointStyles[pointView.value] ?? pointStyles.coverage;
    const key = view.keys[view.group(place)];
    const lightOutline = basemap.value === 'satellite' && key.filled;
    return {
      radius:active ? 8 : overviewMarkerSize(place),
      weight:active ? 3 : lightOutline ? .8 : 1.3,
      opacity:active ? 1 : .92,
      color:active ? selectedColor : lightOutline ? '#fffefa' : key.color,
      fillColor:key.filled && !active ? key.color : '#fffefa',
      fillOpacity:key.filled && !active ? .83 : 1
    };
  }

  function clearSelection() {
    focusPoints.clearLayers();
    if (selected && pinsById.has(selected.id)) pinsById.get(selected.id).setStyle(pinStyle(selected));
    selected = null;
    recordDetail.replaceChildren();
  }

  function selectPlace(place, move, openPopup) {
    clearSelection();
    selected = place;
    const pin = pinsById.get(place.id) ??
      L.circleMarker([place.lat, place.lon], pinStyle(place, true))
        .bindPopup(() => describe(place)).addTo(focusPoints);
    pin.setStyle(pinStyle(place, true)).bringToFront();
    recordDetail.replaceChildren(describe(place));
    for (const button of results.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.id) === place.id));
    }
    if (!move) return;
    const zoom = Math.max(map.getZoom(), 12);
    map.setView([place.lat, place.lon], zoom, { animate:!reducedMotion.matches });
    if (openPopup) pin.openPopup();
  }

  function showComparison(active) {
    comparisonButton.setAttribute('aria-pressed', String(active));
    comparisonPanel.hidden = !active;
    if (!active) return;
    const subset = scope.value;
    $('comparison-current').textContent = recordSets[subset].label;
    const [abudhabi, sharjah] = comparisonRegions.map(region => region[subset]);
    for (const [key, metrics] of [['abudhabi', abudhabi], ['sharjah', sharjah]]) {
      const percentage = $(`comparison-${key}`);
      const coverage = `${metrics.coverage.toFixed(1)}%`;
      percentage.textContent = coverage;
      percentage.closest('.comparison-count').style.setProperty('--coverage', coverage);
      $(`comparison-${key}-total`).textContent = `${count(metrics.withArabic)} of ${count(metrics.total)} records`;
    }
    for (const button of comparisonScopeButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.comparisonScope === subset));
    }
    $('comparison-note').textContent = recordSets[subset].comparison;
  }

  function drawLegend(keys, totals, note, isGrid = false) {
    for (const [i,key] of keys.entries()) {
      $(`view-label-${i}`).textContent = key.label;
      const swatch = $(`view-swatch-${i}`);
      swatch.className = `dot ${key.filled ? 'filled' : 'hollow'}${isGrid ? ' is-cell' : ''}`;
      swatch.classList.toggle('large-dot', Boolean(key.large));
      swatch.classList.toggle('dashed-cell', Boolean(key.dashed));
      swatch.style.borderColor = key.color;
      swatch.style.backgroundColor = key.filled ? key.color : 'var(--white)';
      $(countIds[i]).textContent = count(totals[i]);
    }
    $('view-extra').hidden = keys.length < 3;
    $('view-note').textContent = note;
  }


  function describeSquare(sections, places) {
    const card = document.createElement('div');
    card.className = 'record';
    const heading = document.createElement('h4');
    heading.textContent = sections === places ? 'Equal counts' :
      sections > places ? 'More neighborhood sections' : 'More populated places';
    const row = document.createElement('p');
    row.textContent = `${count(sections)} neighborhood sections · ${count(places)} populated places`;
    const context = document.createElement('p');
    context.textContent = 'Counts of the two GeoNames codes within this square.';
    card.append(heading, row, context);
    return card;
  }

  function drawDominanceGrid() {
    const cells = new Map();
    for (const {place} of visible) {
      const code = place.featureCode;
      if (code !== 'PPLX' && code !== 'PPL') continue;
      const west = Math.floor((place.lon + 180) / gridSize) * gridSize - 180;
      const south = Math.floor((place.lat + 90) / gridSize) * gridSize - 90;
      const id = `${south},${west}`;
      const cell = cells.get(id) ?? {south, west, PPLX:0, PPL:0};
      cell[code] += 1;
      cells.set(id, cell);
    }
    const totals = [0,0,0];
    for (const [id, {south, west, PPLX, PPL}] of [...cells].sort(([,a],[,b]) => b.south-a.south || a.west-b.west)) {
      if (PPLX + PPL < 2) continue;
      const rank = PPLX > PPL ? 0 : PPLX < PPL ? 1 : 2;
      const {color, dashed} = dominanceKeys[rank];
      const square = L.rectangle([[south,west],[south+gridSize,west+gridSize]], {
        color, weight:dashed ? 1.6 : 1, dashArray:dashed ? '4 3' : null,
        fillColor:dashed ? '#fffefa' : color, fillOpacity:dashed ? .55 : .45
      }).bindPopup(() => describeSquare(PPLX, PPL), {maxWidth:285});
      square.on('click', () => { gridSelect.value = id; });
      square.addTo(grid);
      gridSquares.set(id, square);
      const center = square.getBounds().getCenter();
      gridSelect.add(new Option(
        `${center.lat.toFixed(2)}° N, ${center.lng.toFixed(2)}° E · ${PPLX} PPLX / ${PPL} PPL`,
        id
      ));
      totals[rank] += 1;
    }
    gridSelect.disabled = gridSquares.size === 0;
    drawLegend(dominanceKeys, totals,
      'Each square is about 14 km by 13 km. Counts compare PPLX and PPL only. Squares with fewer than two eligible records are blank.', true);
  }

  gridSelect.addEventListener('change', () => {
    const square = gridSquares.get(gridSelect.value);
    if (!square) return;
    map.fitBounds(square.getBounds(), {padding:[20,20], maxZoom:11, animate:false});
    square.openPopup();
  });

  function drawMarkers({ fit = true } = {}) {
    map.closePopup();
    clearSelection();
    points.clearLayers();
    pinsById.clear();
    grid.clearLayers();
    gridSquares.clear();
    gridSelect.length = 1;
    gridSelect.value = '';
    const isGrid = pointView.value === 'dominant';
    $('grid-inspector').hidden = !isGrid;
    scope.disabled = isGrid;
    if (isGrid) scope.value = 'all';
    const area = emirate.value;
    const isComparing = area === 'comparison';
    const recordSet = recordSets[scope.value];
    visible = index.filter(({ place }) =>
      inRegion(place, area) && recordSet.includes(place)
    );
    if (isGrid) {
      drawDominanceGrid();
    } else {
      const view = pointStyles[pointView.value];
      const totals = view.keys.map(() => 0);
      const classified = visible.map(({place}) => ({place, group:view.group(place)}));
      for (const {place, group} of classified.sort((a,b) => b.group - a.group)) {
        const pin = L.circleMarker([place.lat, place.lon], pinStyle(place));
        pin.bindPopup(() => describe(place), {maxHeight:240, maxWidth:270});
        pin.on('click', () => selectPlace(place, false, false));
        points.addLayer(pin);
        pinsById.set(place.id, pin);
        totals[group] += 1;
      }
      const note = pointView.value === 'date' && scope.value !== 'all'
        ? 'This record set excludes the March 14 group. Choose All records to see the highlighted entries.'
        : view.note;
      drawLegend(view.keys, totals, note);
    }
    const region = emirate.value === 'all' ? 'UAE' : emirate.selectedOptions[0].text;
    $('scope-text').textContent = isGrid
      ? `${region} · ${count(gridSquares.size)} squares`
      : `${region} · ${recordSet.label} · ${count(visible.length)}`;
    showComparison(isComparing);
    drawReferenceLayer();
    if (fit) {
      const coordinates = visible.map(({place}) => [place.lat, place.lon]);
      coordinates.push(...[...referencePins.keys()].map(place => [place.lat, place.lon]));
      if (coordinates.length && emirate.value !== 'all') {
        map.fitBounds(coordinates, {padding:[20,20], maxZoom:12, animate:false});
      } else {
        map.fitBounds(wholeCountry, {padding:[10,10], animate:false});
      }
    }
  }

  function renderResults() {
    results.replaceChildren();
    for (const { place } of hits.slice(0, limit)) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.id = place.id;
      button.setAttribute('aria-pressed', String(place.id === selected?.id));
      const name = document.createElement('bdi');
      name.dir = 'auto';
      name.textContent = place.name;
      const meta = document.createElement('span');
      meta.textContent = `${place.emirate} · ${place.featureCode} · ${place.id}`;
      button.append(name, meta);
      button.addEventListener('click', () => selectPlace(place, true, false));
      li.append(button);
      results.append(li);
    }
    more.hidden = hits.length <= limit;
  }

  let activeQuery = '';

  function runSearch({ focus = false, preferId = null } = {}) {
    map.closePopup();
    clearSelection();
    activeQuery = query.value;
    const key = searchKey(activeQuery);
    limit = 6;
    hits = [];
    if (!key) {
      status.textContent = 'Search a name or select a point on the map.';
      renderResults();
      return;
    }
    hits = visible.filter(item => item.labels.some(label => label.includes(key)));
    hits.sort((a, b) => Number(b.labels.includes(key)) - Number(a.labels.includes(key)) || a.place.name.localeCompare(b.place.name) || a.place.id - b.place.id);
    if (hits.length) {
      status.textContent = hits.length === 1 ? '1 matching record in this view.' : `${count(hits.length)} matching records in this view.`;
      const exact = hits.filter(item => item.labels.includes(key));
      const best = hits.find(p => p.place.id === preferId) ??
        (exact.length === 1 ? exact[0] : hits.length === 1 ? hits[0] : null);
      if (best && focus) selectPlace(best.place, true, false);
    } else {
      const negativeArabic = searchKey(summary.examples.negative.unmatchedArabic);
      const gapExample = key === negativeArabic &&
        visible.some(p => p.place.id === summary.examples.negative.id);
      if (gapExample) {
        status.textContent = 'No recorded match for النحوة in this snapshot. Nahwa has a recorded Latin-script spelling.';
        const alternate = document.createElement('button');
        alternate.type = 'button';
        alternate.className = 'quiet-button search-alternate';
        alternate.textContent = 'Search for Nahwa';
        alternate.addEventListener('click', () => submitExample(summary.examples.negative.latin, summary.examples.negative.id));
        recordDetail.append(alternate);
      } else if (!offerReferenceMatch(key)) {
        status.textContent = 'No recorded name matches in this view. Try a shorter spelling or broaden the filters.';
      }
    }
    renderResults();
  }

  function revealSearchOnPhone() {
    if (!window.matchMedia('(max-width:720px)').matches) return;
    status.focus({preventScroll:true});
    status.scrollIntoView({block:'start',behavior:reducedMotion.matches ? 'instant' : 'smooth'});
  }

  function submitExample(name, preferId) {
    query.value = name;
    runSearch({focus:true,preferId});
    if (selected) map.invalidateSize({pan:false});
    revealSearchOnPhone();
  }

  function currentViewURL() {
    const url = new URL(location.href);
    const params = new URLSearchParams({
      region:emirate.value, scope:scope.value, view:pointView.value, base:basemap.value
    });
    UAEViewLinks.writePosition(params, map);
    if (activeQuery) params.set('q', activeQuery);
    if (selected) params.set('id', selected.id);
    else if (gridSquares.has(gridSelect.value)) params.set('square', gridSelect.value);
    if ($('reference-toggle')?.getAttribute('aria-pressed') === 'true') params.set('reference', '1');
    url.search = params;
    url.hash = 'atlas';
    return url;
  }

  function updateHexAreaLink() {
    const url = new URL('uae-feature-hex-map.html', location.href);
    UAEViewLinks.writePosition(url.searchParams, map);
    $('open-hex-area').href = url;
  }

  function restoreView() {
    const params = new URLSearchParams(location.search);
    for (const [parameter, menu] of [['region', emirate], ['scope', scope], ['view', pointView], ['base', basemap]]) {
      const value = params.get(parameter);
      if ([...menu.options].some(option => option.value === value)) menu.value = value;
    }
    if (pointView.value !== 'coverage' || basemap.value !== 'light') pointView.closest('details').open = true;
    if (referenceToggle && params.get('reference') === '1') {
      referenceToggle.setAttribute('aria-pressed', 'true');
      referenceToggle.closest('details').open = true;
    }
    const position = UAEViewLinks.readPosition(params);
    if (position) map.setView(position.center, position.zoom, {animate:false});
    drawBasemap();
    drawMarkers({fit:!position});
    query.value = params.get('q') ?? '';
    if (query.value) runSearch();
    const id = params.get('id');
    const found = visible.find(item => String(item.place.id) === id);
    if (found) selectPlace(found.place, !position, false);
    const squareId = params.get('square');
    const square = gridSquares.get(squareId);
    if (square) {
      gridSelect.value = squareId;
      if (position) {
        const popup = square.getPopup();
        popup.options.autoPan = false;
        square.openPopup();
        popup.options.autoPan = true;
      } else {
        gridSelect.dispatchEvent(new Event('change'));
      }
    }
    updateHexAreaLink();
    map.on('moveend', updateHexAreaLink);
    UAEViewLinks.bindCopy($('copy-view'), $('view-link-status'), $('view-link'), currentViewURL);
  }

  pointView.addEventListener('change', () => {
    drawMarkers({fit:false});
    runSearch();
  });
  $('search-form').addEventListener('submit', event => {
    event.preventDefault();
    runSearch({focus:true});
    revealSearchOnPhone();
  });
  for (const filter of [scope, emirate]) filter.addEventListener('change', () => {
    drawMarkers();
    runSearch();
  });
  for (const button of comparisonScopeButtons) {
    button.addEventListener('click', () => {
      if (pointView.value === 'dominant') pointView.value = 'coverage';
      scope.value = button.dataset.comparisonScope;
      scope.dispatchEvent(new Event('change'));
    });
  }
  comparisonButton.addEventListener('click', () => {
    if (pointView.value === 'dominant') pointView.value = 'coverage';
    emirate.value = emirate.value === 'comparison' ? 'all' : 'comparison';
    query.value = '';
    drawMarkers();
    runSearch();
  });
  more.addEventListener('click', () => {
    const previous = limit;
    limit += 12;
    renderResults();
    results.querySelectorAll('button')[previous]?.focus();
  });
  referenceToggle?.addEventListener('click', () => {
    const enable = referenceToggle.getAttribute('aria-pressed') !== 'true';
    referenceToggle.setAttribute('aria-pressed', String(enable));
    if (enable) drawMarkers();
    else drawReferenceLayer();
  });
  $('reference-list-link')?.addEventListener('click', () => {
    referenceRegister.open = true;
    referenceRegister.querySelector('summary').focus({preventScroll:true});
    referenceRegister.scrollIntoView({block:'start',behavior:reducedMotion.matches ? 'instant' : 'smooth'});
  });
  $('reset').addEventListener('click', () => {
    query.value = '';
    pointView.value = 'coverage';
    if (basemap.value !== 'light') {
      basemap.value = 'light';
      drawBasemap();
    }
    referenceToggle?.setAttribute('aria-pressed', 'false');
    scope.value = 'all';
    emirate.value = 'all';
    drawMarkers();
    runSearch();
  });
  const demo = {
    latin:[summary.examples.positive.latin,summary.examples.positive.id],
    arabic:[summary.examples.positive.arabic,summary.examples.positive.id],
    'gap-latin':[summary.examples.negative.latin,summary.examples.negative.id],
    'gap-arabic':[summary.examples.negative.unmatchedArabic,null]
  };
  for (const button of document.querySelectorAll('[data-example]')) {
    button.addEventListener('click', () => {
      const [name, preferId] = demo[button.dataset.example];
      if (scope.value !== 'all' || emirate.value !== 'all') {
        scope.value = 'all';
        emirate.value = 'all';
        drawMarkers();
      }
      submitExample(name, preferId);
    });
  }

  map.on('zoomend', () => {
    for (const { place } of visible) {
      pinsById.get(place.id)?.setRadius(place.id === selected?.id ? 8 : overviewMarkerSize(place));
    }
  });
  renderReferenceRegister();
  restoreView();
})();
