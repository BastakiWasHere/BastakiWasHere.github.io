"use strict";

const get = id => document.getElementById(id);
const data = JSON.parse(get("embedded-records").textContent);
const outline = JSON.parse(get("embedded-outline").textContent);
get("snapshot").textContent = "Archive dated " + data.meta.snapshot;
get("map-nav").hidden = !location.pathname.endsWith("/which-uae-can-you-find/uae-feature-hex-map.html");
const names = new Map(data.featureCounts.map(row => [row.code, row.name]));
const totals = new Map(data.featureCounts.map(row => [row.code, row.count]));
const label = code => {
  const source = names.get(code) || code;
  return source.charAt(0).toUpperCase() + source.slice(1);
};
const number = new Intl.NumberFormat("en");
const palette = ["#315f63", "#b57237", "#924d67", "#5862a0", "#8a6928", "#53856e", "#b85e46", "#6e5f90"];
const countBands = [
  {max:4, label:"1–4", color:"#e2eee9"},
  {max:14, label:"5–14", color:"#bcdbd1"},
  {max:49, label:"15–49", color:"#83b7a8"},
  {max:149, label:"50–149", color:"#4a8174"},
  {max:Infinity, label:"150+", color:"#17594f"}
];
const pointColors = {HTL:"#9c4c65",SCH:"#33578f"};
const pointCodes = ["SCH","HTL"];
const standardHex = data.selectedCodes.slice();
const masafi = data.points.find(row=>row[0] === 291501);
const studyPosition = masafi.slice(1,3);
const studyToggle = get("example-cells").querySelector("[data-study]");
const studyButtons = Array.from(get("scale-results").querySelectorAll("[data-radius]"));
const all = new Map();
for(const row of data.points){
  const list = all.get(row[3]) || [];
  list.push(row);
  all.set(row[3],list);
}

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const map = L.map("map",{
  minZoom:4,maxZoom:19,zoomSnap:.25,scrollWheelZoom:false,attributionControl:true,
  fadeAnimation:!reducedMotion,zoomAnimation:!reducedMotion
});
const extent = [[22.46,51.03],[26.30,56.78]];
const fitCountry = () => map.fitBounds(extent,{padding:[17,18],animate:false});
L.control.scale({imperial:false}).addTo(map);

const offline = L.layerGroup();
L.geoJSON(outline,{style: feature => ({
  color:"#9d9586", weight:1, fillColor:feature.properties.code==="ARE"?"#fff6e4":"#e7dfd0",
  fillOpacity:1, interactive:false
})}).addTo(offline);
const anchors = [
  [24.15,54.24,"UAE",""],
  [25.2,52.7,"ARABIAN GULF",""],
  [23.5,56.1,"OMAN",""],
  [23.0,51.3,"SAUDI ARABIA",""],
  [24.37,54.43,"Abu Dhabi"," city"],
  [25.23,55.27,"Dubai"," city"],
  [24.10,55.78,"Al Ain"," city"],
  [25.78,56.05,"Ras Al Khaimah"," city"]
];
for(const [lat,lon,name,kind] of anchors){
  const marker = L.marker([lat,lon],{
    interactive:false, keyboard:false,
    icon:L.divIcon({className:"olabel"+kind,html:name,iconSize:null})
  });
  offline.addLayer(marker);
}
offline.on("add",()=>map.attributionControl.addAttribution('<a href="https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2">Natural Earth</a>'));
offline.on("remove",()=>map.attributionControl.removeAttribution('<a href="https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2">Natural Earth</a>'));
map.attributionControl.addAttribution('<a href="https://www.geonames.org/">GeoNames</a>');
const basemaps = {
  outline:offline,
  street:L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
    maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }),
  satellite:L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",{
    maxZoom:19, maxNativeZoom:18, attribution:'<a href="https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer">Esri</a>, Vantor, Earthstar Geographics, and the GIS User Community'
  }),
};
const onlineBasemaps = [basemaps.street,basemaps.satellite];
let activeBasemap = basemaps.outline;
activeBasemap.addTo(map);
const features = L.layerGroup().addTo(map);
let mode = "hex";
let studyOpen = false;
let hexCodes = standardHex.slice();
const hexChecked = new Set(hexCodes);
const pointsChecked = new Set(pointCodes);
let hexLayers = new Map();
let pointLayers = new Map();
const studyPin = L.circleMarker(studyPosition,{
  radius:4,weight:2,color:"#181a19",fillColor:"#fffefa",fillOpacity:1,interactive:false
});

function element(tag,text,cls){
  const node = document.createElement(tag);
  if(text !== undefined) node.textContent = text;
  if(cls) node.className = cls;
  return node;
}

function color(code){
  return mode === "point" ? pointColors[code] : palette[hexCodes.indexOf(code)];
}
function toggleColor(code,swatch){
  swatch.style.setProperty("--symbol",color(code));
}

function typeName(code){
  const item = element("span",label(code));
  item.append(" ",element("code",code,"feature-code"));
  return item;
}

function describeView(){
  const hex = mode === "hex";
  const byCount = hex && get("display").value === "count";
  get("count-key").hidden = !byCount;
  get("tie-key").hidden = !hex || byCount;
  get("filters").classList.toggle("filter-only",byCount);
  get("view-title").textContent = hex ? (byCount ? "Records by hexagon" : "Features by hexagon") : "Schools and hotels";
  get("method").textContent = hex ? (byCount
    ? "Darker hexagons hold more records. Select a cell to see which features it contains."
    : "Color marks the most frequent selected feature type in each "+get("radius").value+" km-radius hexagon."
  ) : "Turn either point layer on or off. The map uses the exact GeoNames school and hotel codes from the UAE country file.";
  get("map-description").textContent = hex
    ? "Use the map zoom buttons or choose a hexagon from the inspector to view counts."
    : "Use the map zoom buttons or choose a point from the inspector to view its recorded name and feature type.";
}

function updateCountLegend(bandCounts){
  const legend = get("count-key");
  legend.replaceChildren();
  for(const [index,band] of countBands.entries()){
    const swatch = element("span",undefined,"swatch");
    swatch.setAttribute("aria-hidden","true");
    swatch.style.setProperty("--symbol",band.color);
    const row = element("li");
    const cells = bandCounts[index];
    row.append(swatch,element("span",band.label+" records"),element("span",number.format(cells)+(cells===1?" cell":" cells"),"count"));
    legend.append(row);
  }
}
function populateFilters(){
  const box = get("filters");
  const selected = mode === "hex" ? hexChecked : pointsChecked;
  box.replaceChildren();
  for(const code of mode === "hex" ? hexCodes : pointCodes){
    const row = element("label",undefined,"feature");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.value = code;
    check.checked = selected.has(code);
    check.addEventListener("change",()=>{
      if(check.checked) selected.add(code);
      else selected.delete(code);
      get("limit").hidden = true;
      render();
    });
    const swatch = element("span",undefined,"swatch " + (mode === "point" ? "point-swatch " : "") + code);
    swatch.setAttribute("aria-hidden","true");
    toggleColor(code,swatch);
    row.append(check,swatch,typeName(code),element("span",number.format(totals.get(code)),"count"));
    box.append(row);
  }
  box.setAttribute("aria-label",mode === "hex" ? "Feature types in hexagon counts" : "Point layers");
  const extras = get("extra");
  extras.replaceChildren(new Option("Choose a type",""));
  for(const record of data.featureCounts){
    if(hexCodes.includes(record.code)) continue;
    extras.add(new Option(label(record.code)+" ("+record.code+") · "+number.format(record.count),record.code));
  }
}

function setBasemap(value){
  get("tile-status").hidden = true;
  if(basemaps[value] === activeBasemap) return;
  map.removeLayer(activeBasemap);
  activeBasemap = basemaps[value];
  activeBasemap.addTo(map);
  if(value !== "outline") activeBasemap.bringToBack();
}

for(const layer of onlineBasemaps){
  let loaded = 0;
  let failed = 0;
  layer.on("loading",()=>{loaded = 0; failed = 0;});
  layer.on("tileload",()=>{loaded++;});
  layer.on("tileerror",()=>{failed++;});
  layer.on("load",()=>{
    if(layer !== activeBasemap || loaded || !failed) return;
    queueMicrotask(()=>{
      if(layer !== activeBasemap) return;
      get("basemap").value = "outline";
      setBasemap("outline");
      const status = get("tile-status");
      status.textContent = "Online tiles are unavailable. The map has returned to the offline outline.";
      status.hidden = false;
    });
  });
}

function hexPopup(bin){
  const content = element("div",undefined,"cell-popup");
  const names = bin.winners.map(label);
  const heading = names.length > 1 ? "Tie for first" : names[0] + " leads";
  content.append(element("h3",heading));
  const where = bin.center.map(coord => coord.toFixed(2)).join("°, ");
  content.append(element("span",number.format(bin.total)+" selected records · "+where+"°","popup-summary"));
  const ul = element("ul");
  for(const [code,count] of bin.counts){
    const li = document.createElement("li");
    li.append(typeName(code),element("strong",number.format(count)));
    const stripe = element("i",undefined,"count-bar");
    stripe.setAttribute("aria-hidden","true");
    stripe.style.setProperty("--share",(100 * count / bin.total) + "%");
    stripe.style.setProperty("--bar",color(code));
    li.append(stripe);
    ul.append(li);
  }
  content.append(ul);
  return content;
}

function pointPopup(row){
  const [id,lat,lon,code,name,arabic] = row;
  const content = element("div",undefined,"point-popup");
  const title = element("h3",name);
  title.dir = "auto";
  content.append(title);
  if(arabic && arabic !== name){
    const secondary = element("div",arabic);
    secondary.lang = "ar";
    secondary.dir = "rtl";
    content.append(secondary);
  }
  content.append(element("div",label(code)+" ("+code+") · "+lat.toFixed(4)+"°, "+lon.toFixed(4)+"°","popup-summary"));
  const record = element("a","GeoNames "+id);
  record.href = "https://www.geonames.org/" + id;
  content.append(record);
  return content;
}

function defineTiePattern(){
  const are = document.querySelector("#map .leaflet-overlay-pane svg");
  if(!are) return;
  const make = name => document.createElementNS("http://www.w3.org/2000/svg",name);
  const defs = make("defs");
  const pattern = make("pattern");
  pattern.setAttribute("id","tie-hatch");
  pattern.setAttribute("width","6");
  pattern.setAttribute("height","6");
  pattern.setAttribute("patternUnits","userSpaceOnUse");
  const rect = make("rect");
  rect.setAttribute("width","6");
  rect.setAttribute("height","6");
  rect.setAttribute("fill","#efe7df");
  const path = make("path");
  path.setAttribute("d","M-1,1 L1,-1 M0,6 L6,0 M5,7 L7,5");
  path.setAttribute("stroke","#5e566d");
  path.setAttribute("stroke-width","1.35");
  pattern.append(rect,path);
  defs.append(pattern);
  are.insertBefore(defs,are.firstChild);
}

function renderHex(){
  const min = Number(get("minimum").value);
  const radius = Number(get("radius").value);
  const byCount = get("display").value === "count";
  const bandCounts = countBands.map(()=>0);
  const {cells,eligibleRecords,drawnRecords,suppressedCells} = UAEHex.aggregate(data.points,hexChecked,radius,min);
  const inspector = get("hex-inspect");
  inspector.replaceChildren(new Option("Choose a cell",""));
  hexLayers = new Map();
  let ties = 0;
  for(const bin of cells){
    const tied = bin.winners.length > 1;
    if(tied) ties++;
    const bandIndex = countBands.findIndex(band=>bin.total<=band.max);
    bandCounts[bandIndex]++;
    const layer = L.polygon(bin.vertices,{
      className:"hex-cell"+(tied?" hex-tie":""), color:tied&&!byCount?"#5e566d":"#343332", weight:1,
      fillOpacity:.87, fillColor:byCount?countBands[bandIndex].color:tied?"url(#tie-hatch)":color(bin.winners[0])
    }).bindPopup(()=>hexPopup(bin),{maxWidth:265,maxHeight:170}).addTo(features);
    hexLayers.set(bin.key,layer);
    layer.on("popupopen",()=>{inspector.value=bin.key;});
    layer.on("popupclose",()=>{if(inspector.value===bin.key) inspector.value="";});
    const what = tied ? "Tie" : label(bin.winners[0]);
    inspector.add(new Option(what+" · "+number.format(bin.total)+" · "+bin.center[0].toFixed(2)+", "+bin.center[1].toFixed(2),bin.key));
  }
  if(byCount) updateCountLegend(bandCounts);
  get("stats").textContent = number.format(cells.length)+" hexagons · "+number.format(ties)+
    (byCount?" ties by feature type · ":" ties · ")+
    number.format(drawnRecords)+" records shown out of "+number.format(eligibleRecords)+" selected · "+
    number.format(suppressedCells)+" cells hidden below the minimum · "+number.format(data.meta.total)+" UAE source records";
  if(!hexChecked.size) get("stats").append(". Check a feature type to show cells.");
}

function studyKey(radius){
  return UAEHex.bucket(...UAEHex.project(...studyPosition),radius).join(",");
}

function renderScaleStudy(){
  const visible = mode === "hex" && studyOpen;
  get("scale-study").hidden = !visible;
  studyToggle.setAttribute("aria-expanded",String(visible));
  studyPin.remove();
  if(!visible) return;
  studyPin.addTo(map).bringToFront();
  const min = Number(get("minimum").value);
  const memberships = new Map();
  for(const button of studyButtons){
    const radius = Number(button.dataset.radius);
    const key = studyKey(radius);
    const records = data.points.filter(([,lat,lon,code])=>
      hexChecked.has(code) && UAEHex.bucket(...UAEHex.project(lat,lon),radius).join(",") === key
    );
    memberships.set(radius,new Set(records.map(row=>row[0])));
    const [cell] = UAEHex.aggregate(records,hexChecked,radius).cells;
    const heading = !cell ? "No selected records" :
      cell.total < min ? "Below the display minimum" : cell.winners.map(label).join(" / ");
    const count = !cell ? "0 records" :
      cell.total < min ? number.format(cell.total)+" records" :
      number.format(cell.counts[0][1])+" of "+number.format(cell.total)+(cell.winners.length>1?" each · tie":" records");
    button.replaceChildren(element("span",radius+" km radius"),element("strong",heading),element("small",count));
    button.setAttribute("aria-pressed",String(radius === Number(get("radius").value)));
  }
  const [small,mid] = [memberships.get(6),memberships.get(12)];
  const enter = [...mid].filter(id=>!small.has(id)).length;
  const leave = [...small].filter(id=>!mid.has(id)).length;
  get("scale-delta").textContent = "From 6 to 12 km, "+number.format(enter)+" records enter and "+
    number.format(leave)+" leave as the grid boundaries shift.";
}

function renderPoints(){
  const inspector = get("point-inspect");
  inspector.replaceChildren(new Option("Choose a record",""));
  pointLayers = new Map();
  const rows = ["HTL","SCH"].filter(code=>pointsChecked.has(code)).flatMap(code=>all.get(code));
  for(const row of rows){
    const [id,lat,lon,code] = row;
    const school = code === "SCH";
    const marker = L.circleMarker([lat,lon],{
      className:"place-point",
      radius:school?4.5:3.25, color:school?pointColors.SCH:"#fff8ef",
      fillColor:school?"#fff8ef":pointColors.HTL, fillOpacity:school?.98:.75, weight:school?2:0.55
    }).bindPopup(()=>pointPopup(row),{maxWidth:240,maxHeight:170}).addTo(features);
    pointLayers.set(String(id),marker);
    marker.on("popupopen",()=>{inspector.value=String(id);});
    marker.on("popupclose",()=>{if(inspector.value===String(id)) inspector.value="";});
  }
  for(const [id,lat,lon,code,name] of rows.slice().sort((a,b)=>a[4].localeCompare(b[4]))){
    inspector.add(new Option(name+" · "+label(code)+" · "+id,String(id)));
  }
  const shownSchools = pointsChecked.has("SCH") ? totals.get("SCH") : 0;
  const shownHotels = pointsChecked.has("HTL") ? totals.get("HTL") : 0;
  get("stats").textContent = number.format(rows.length)+" points · "+number.format(shownSchools)+" schools · "+
    number.format(shownHotels)+" hotels · "+number.format(data.meta.total)+" UAE source records";
  if(!pointsChecked.size) get("stats").append(". Check Schools or Hotels to show records.");
}

function render(){
  map.closePopup();
  get("inspection-live").textContent = "";
  features.clearLayers();
  if(mode === "hex") renderHex();
  else renderPoints();
  renderScaleStudy();
}

function setMode(next){
  mode = next;
  const hex = mode === "hex";
  get("hex-mode").setAttribute("aria-pressed",String(hex));
  get("point-mode").setAttribute("aria-pressed",String(!hex));
  get("hex-tools").hidden = !hex;
  get("hex-inspect-label").hidden = !hex;
  get("extra-label").hidden = !hex;
  get("example-cells").hidden = !hex;
  get("point-tools").hidden = hex;
  get("point-reading").hidden = hex;
  get("limit").hidden = true;
  describeView();
  populateFilters();
  render();
}

map.on("popupopen",event=>{
  const details = event.popup.getElement()?.querySelector(".leaflet-popup-content");
  if(details && details.scrollHeight > details.clientHeight){
    details.tabIndex = 0;
    details.setAttribute("role","region");
    details.setAttribute("aria-label",mode === "hex" ? "Hexagon records" : "Place details");
  }
  const parts = details?.querySelectorAll("h3, [lang=ar], .popup-summary, li, a");
  if(parts) get("inspection-live").textContent = Array.from(parts,part=>part.innerText).join(". ");
});

get("hex-mode").addEventListener("click",()=>setMode("hex"));
get("point-mode").addEventListener("click",()=>setMode("point"));
get("basemap").addEventListener("change",event=>setBasemap(event.target.value));
get("minimum").addEventListener("change",render);
function changeRadius(radius){
  get("radius").value = radius;
  describeView();
  render();
  if(studyOpen) openInPlace(hexLayers.get(studyKey(Number(radius))));
}
get("radius").addEventListener("change",event=>changeRadius(event.target.value));
for(const button of studyButtons){
  button.addEventListener("click",()=>changeRadius(button.dataset.radius));
}
get("close-scale").addEventListener("click",()=>{
  studyOpen = false;
  renderScaleStudy();
  studyToggle.focus();
});
get("display").addEventListener("change",()=>{
  describeView();
  render();
});
get("extra").addEventListener("change",event=>{
  const code = event.target.value;
  if(!code) return;
  const uncheckedSlot = hexCodes.findIndex(current=>!hexChecked.has(current));
  if(uncheckedSlot<0){
    const warning = get("limit");
    warning.textContent = "Uncheck a type first. Each hexagon can compare up to eight types.";
    warning.hidden = false;
    event.target.value = "";
    return;
  }
  hexCodes[uncheckedSlot] = code;
  hexChecked.add(code);
  get("limit").hidden = true;
  populateFilters();
  get("extra").focus();
  render();
});
function showSelection(select,lookup){
  const layer = lookup(select.value);
  if(layer) layer.openPopup();
  else map.closePopup();
}
function openInPlace(layer){
  if(!layer) return;
  const popup = layer.getPopup();
  const {autoPan} = popup.options;
  popup.options.autoPan = false;
  layer.openPopup();
  popup.options.autoPan = autoPan;
}
get("hex-inspect").addEventListener("change",event=>showSelection(event.target,key=>hexLayers.get(key)));
get("point-inspect").addEventListener("change",event=>showSelection(event.target,key=>pointLayers.get(key)));
function restoreHexDefaults(){
  hexCodes = standardHex.slice();
  hexChecked.clear();
  hexCodes.forEach(code=>hexChecked.add(code));
  get("minimum").value = "2";
  get("display").value = "dominance";
  get("radius").value = "12";
}
for(const button of get("example-cells").querySelectorAll("[data-example]")){
  button.addEventListener("click",()=>{
    restoreHexDefaults();
    studyOpen = button.hasAttribute("data-study");
    if(button.dataset.omit) hexChecked.delete(button.dataset.omit);
    if(studyOpen) map.setView(studyPosition,8.5,{animate:false});
    setMode("hex");
    const layer = hexLayers.get(button.dataset.example);
    if(studyOpen) openInPlace(layer);
    else layer?.openPopup();
    if(studyOpen) get("scale-title").focus({preventScroll:true});
    get(studyOpen ? "scale-study" : "map").scrollIntoView({
      block:studyOpen ? "start" : "nearest",behavior:reducedMotion ? "auto" : "smooth"
    });
  });
}
get("reset").addEventListener("click",()=>{
  restoreHexDefaults();
  studyOpen = false;
  pointsChecked.clear();
  pointCodes.forEach(code=>pointsChecked.add(code));
  get("basemap").value = "outline";
  setBasemap("outline");
  fitCountry();
  setMode("hex");
});

function positionOtherMap(){
  const other = new URL("names-map.html",location.href);
  UAEViewLinks.writePosition(other.searchParams,map);
  get("names-area").href = other.href;
}

function hexViewURL(){
  const url = new URL(location.href);
  url.hash = "";
  url.search = "";
  const params = url.searchParams;
  UAEViewLinks.writePosition(params,map);
  const values = {
    mode,radius:get("radius").value,min:get("minimum").value,display:get("display").value,
    basemap:get("basemap").value,codes:hexCodes.join(","),active:[...hexChecked].join(","),
    points:[...pointsChecked].join(",")
  };
  for(const [key,value] of Object.entries(values)) params.set(key,value);
  if(studyOpen) params.set("study","masafi");
  const selected = get(mode === "hex" ? "hex-inspect" : "point-inspect").value;
  if(selected) params.set(mode === "hex" ? "cell" : "point",selected);
  return url;
}

function readHexView(params){
  for(const [id,key] of [["radius","radius"],["minimum","min"],["display","display"],["basemap","basemap"]]){
    const menu = get(id);
    const value = params.get(key);
    if(Array.from(menu.options).some(option=>option.value === value)) menu.value = value;
  }
  const codes = [...new Set((params.get("codes") ?? "").split(","))].filter(code=>names.has(code));
  if(codes.length === standardHex.length){
    hexCodes = codes;
    hexChecked.clear();
    hexCodes.forEach(code=>hexChecked.add(code));
  }
  for(const [key,allowed,checked] of [["active",hexCodes,hexChecked],["points",pointCodes,pointsChecked]]){
    if(!params.has(key)) continue;
    const values = params.get(key).split(",").filter(Boolean);
    if(!values.every(value=>allowed.includes(value))) continue;
    checked.clear();
    values.forEach(code=>checked.add(code));
  }
  studyOpen = params.get("study") === "masafi";
  const position = UAEViewLinks.readPosition(params);
  if(position) map.setView(position.center,position.zoom,{animate:false});
  else if(studyOpen) map.setView(studyPosition,8.5,{animate:false});
  else fitCountry();
  setBasemap(get("basemap").value);
  setMode(params.get("mode") === "point" ? "point" : "hex");
  const layer = mode === "hex"
    ? hexLayers.get(params.get("cell") ?? (studyOpen ? studyKey(Number(get("radius").value)) : ""))
    : pointLayers.get(params.get("point"));
  if(position || studyOpen) openInPlace(layer);
  else layer?.openPopup();
}

readHexView(new URLSearchParams(location.search));
defineTiePattern();
positionOtherMap();
map.on("moveend",positionOtherMap);
UAEViewLinks.bindCopy(get("copy-hex-view"),get("hex-share-status"),get("hex-share-url"),hexViewURL);
