(()=>{"use strict";
const center=[101.6869,3.139],zoom=12.15,el=id=>document.getElementById(id),errorBox=el("map-error");
const showError=message=>{errorBox.hidden=false;errorBox.style.display="grid";errorBox.textContent="Map loading issue: "+message;};
const hideError=()=>{errorBox.hidden=true;errorBox.style.display="none";};
if(!window.maplibregl){showError("MapLibre library did not load. Check access to unpkg.com.");return;}
const styleUrl="https://tiles.openfreemap.org/styles/liberty";
fetch(styleUrl).then(response=>{if(!response.ok)throw new Error("Style request returned HTTP "+response.status);return response.json();}).then(style=>{
  // OpenFreeMap documents /backup_planet as a mirror for every /planet URL.
  const rewrite=value=>typeof value==="string"?value.replaceAll("https://tiles.openfreemap.org/planet","https://tiles.openfreemap.org/backup_planet"):value;
  if(style.sources)for(const source of Object.values(style.sources)){if(source.url)source.url=rewrite(source.url);if(source.tiles)source.tiles=source.tiles.map(rewrite);}
  if(style.glyphs)style.glyphs=rewrite(style.glyphs);
  if(style.sprite)style.sprite=rewrite(style.sprite);
  const map=new maplibregl.Map({container:"map",style,center,zoom,pitch:58,bearing:-12,maxPitch:75,attributionControl:true});
  map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),"bottom-right");
  map.addControl(new maplibregl.ScaleControl({maxWidth:100,unit:"metric"}),"bottom-left");
  let firstMapLoad=false;
  map.on("load",()=>{firstMapLoad=true;hideError();try{const source=map.getStyle().sources?.openmaptiles;if(source&&!map.getLayer("xaven-3d-buildings")){const label=(map.getStyle().layers||[]).find(x=>x.type==="symbol"&&x.layout?.["text-field"]);map.addLayer({id:"xaven-3d-buildings",source:"openmaptiles","source-layer":"building",type:"fill-extrusion",minzoom:13.5,paint:{"fill-extrusion-color":["interpolate",["linear"],["coalesce",["get","render_height"],8],0,"#dce3e9",80,"#b9c8d5",180,"#9fb3c4"],"fill-extrusion-height":["interpolate",["linear"],["zoom"],13.5,0,14.5,["coalesce",["get","render_height"],8]],"fill-extrusion-base":["coalesce",["get","render_min_height"],0],"fill-extrusion-opacity":.88}},label?.id);}}catch(e){console.warn("3D building layer skipped:",e);}new maplibregl.Marker({color:"#246bfe"}).setLngLat(center).setPopup(new maplibregl.Popup({offset:22}).setHTML("<b>Kuala Lumpur</b><br><small>Property listings will be added in Phase 2</small>")).addTo(map); loadTransitNetwork(map); loadPublishedProjects(map,maplibregl);});
  map.on("error",event=>{const message=event?.error?.message||"A map resource failed to load.";console.error("MapLibre resource error:",event.error||event);if(!firstMapLoad)showError(message);});
  const areas={"klcc":[[101.7117,3.1579],15.3],"mont kiara":[[101.6505,3.1655],14.8],"bangsar":[[101.668,3.129],14.8],"bukit bintang":[[101.71,3.1466],15.2],"cheras":[[101.741,3.106],14.2],"setapak":[[101.711,3.202],14.2],"wangsa maju":[[101.735,3.205],14.4],"sentul":[[101.695,3.176],14.4],"kuala lumpur city centre":[center,13.8]};
  function view(v){map.easeTo({pitch:v==="3d"?58:0,bearing:v==="3d"?-12:0,duration:800});document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===v));}
  function reset(){map.flyTo({center,zoom,pitch:58,bearing:-12,duration:1000});view("3d");el("search").value="";el("clear").hidden=true;el("status").textContent="Try KLCC, Mont Kiara or Bangsar.";}
  document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>view(b.dataset.view)));
  el("reset").onclick=reset;el("overview").onclick=reset;
  let userLocationMarker=null;
  const nearbyButton=el("nearby-me");
  if(nearbyButton)nearbyButton.addEventListener("click",()=>{
    if(!navigator.geolocation){el("status").textContent="Location is not supported by this browser.";return;}
    nearbyButton.disabled=true;nearbyButton.classList.add("is-loading");nearbyButton.textContent="Locating…";
    navigator.geolocation.getCurrentPosition(position=>{
      const lat=position.coords.latitude,lng=position.coords.longitude;
      const locationElement=document.createElement("div");locationElement.className="user-location-marker";locationElement.setAttribute("aria-label","Your current location");
      if(userLocationMarker)userLocationMarker.remove();
      userLocationMarker=new maplibregl.Marker({element:locationElement,anchor:"center"}).setLngLat([lng,lat]).addTo(map);
      const nearby=window.__xavenProjectMarkers||[];
      let nearbyCount=0;
      nearby.forEach(item=>{
        const distance=haversineKm({lat,lng},{lat:item.lat,lng:item.lng});
        const isNearby=distance<=5;
        item.element.classList.toggle("is-nearby",isNearby);
        item.element.classList.toggle("is-not-nearby",!isNearby);
        if(isNearby)nearbyCount++;
      });
      map.flyTo({center:[lng,lat],zoom:14.8,pitch:58,bearing:-12,duration:1300,essential:true});
      el("status").textContent="Your location shown · "+nearbyCount+" project"+(nearbyCount===1?"":"s")+" within 5 km highlighted. All projects remain visible.";
      nearbyButton.textContent="◎  Nearby Me";nearbyButton.disabled=false;nearbyButton.classList.remove("is-loading");
    },error=>{
      const message=error.code===1?"Location permission denied. Allow location access in your browser settings.":error.code===2?"Your location is currently unavailable. Try again in an open area.":"Location request timed out. Please try again.";
      el("status").textContent=message;nearbyButton.textContent="◎  Nearby Me";nearbyButton.disabled=false;nearbyButton.classList.remove("is-loading");
    },{enableHighAccuracy:true,timeout:15000,maximumAge:60000});
  });

  const search=()=>{const q=el("search").value.trim().toLowerCase();el("clear").hidden=!q;if(!q)return;const a=areas[q];if(!a){el("status").textContent="Not found in this starter search. Try a suggested area.";return;}map.flyTo({center:a[0],zoom:a[1],pitch:58,bearing:-12,duration:950});el("status").textContent="Showing "+q.replace(/\\b\\w/g,c=>c.toUpperCase())+".";};
  el("search").addEventListener("keydown",e=>{if(e.key==="Enter")search();});el("search").addEventListener("input",()=>{el("clear").hidden=!el("search").value.trim();});el("clear").onclick=()=>{el("search").value="";el("clear").hidden=true;el("status").textContent="Try KLCC, Mont Kiara or Bangsar.";};
}).catch(e=>{console.error("Map style initialization failed:",e);showError(e.message||"Could not fetch the map style.");});


function openProjectPanel(p,safe,map){
 let panel=document.getElementById("project-panel");
 if(!panel){
  panel=document.createElement("section");panel.id="project-panel";panel.className="project-panel";panel.setAttribute("aria-label","Project details");panel.setAttribute("aria-hidden","true");
  panel.innerHTML="<div class='project-panel-head'><span class='panel-kicker'>XAVEN PROPERTY MAP</span><button type='button' class='panel-close' aria-label='Close project details'>×</button></div><div class='project-panel-content'></div>";
  document.body.appendChild(panel);
  panel.querySelector(".panel-close").addEventListener("click",()=>closeProjectPanel(map));
  document.addEventListener("keydown",e=>{if(e.key==="Escape"){const zoom=document.getElementById("xaven-layout-zoom");if(zoom?.classList.contains("is-visible")){zoom.classList.remove("is-visible");zoom.setAttribute("aria-hidden","true");return;}closeProjectPanel(map);}});
 }
 const content=panel.querySelector(".project-panel-content");
 content.addEventListener("click",e=>{
  const trigger=e.target.closest(".layout-zoom-trigger");
  if(!trigger)return;
  e.preventDefault();
  const imageUrl=trigger.dataset.layoutImage;
  if(!imageUrl)return;
  let zoom=document.getElementById("xaven-layout-zoom");
  if(!zoom){
   zoom=document.createElement("div");
   zoom.id="xaven-layout-zoom";
   zoom.className="layout-zoom-overlay";
   zoom.setAttribute("aria-hidden","true");
   zoom.innerHTML="<button type='button' class='layout-zoom-close' aria-label='Close enlarged floor plan'>×</button><button type='button' class='layout-zoom-nav prev' aria-label='Previous layout'>‹</button><img class='layout-zoom-image' alt='Enlarged floor plan'><button type='button' class='layout-zoom-nav next' aria-label='Next layout'>›</button><div class='layout-zoom-caption'></div><div class='layout-zoom-hint'>SWIPE LEFT OR RIGHT TO EXPLORE</div>";
   document.body.appendChild(zoom);
   zoom.addEventListener("click",ev=>{if(ev.target===zoom||ev.target.closest(".layout-zoom-close")){zoom.classList.remove("is-visible");zoom.setAttribute("aria-hidden","true");}});
   zoom.querySelector(".layout-zoom-nav.prev").addEventListener("click",()=>showZoomLayout(zoomLayoutIndex-1));
   zoom.querySelector(".layout-zoom-nav.next").addEventListener("click",()=>showZoomLayout(zoomLayoutIndex+1));
   let swipeStartX=null;
   zoom.addEventListener("touchstart",ev=>{swipeStartX=ev.changedTouches[0]?.clientX??null;},{passive:true});
   zoom.addEventListener("touchend",ev=>{if(swipeStartX===null)return;const dx=ev.changedTouches[0].clientX-swipeStartX;swipeStartX=null;if(Math.abs(dx)>45)showZoomLayout(zoomLayoutIndex+(dx<0?1:-1));},{passive:true});
  }
  const showZoomLayout=i=>{
   const items=(p.layouts||[]).filter(x=>x&&x.image);
   if(!items.length)return;
   zoomLayoutIndex=(i+items.length)%items.length;
   const item=items[zoomLayoutIndex];
   zoom.querySelector(".layout-zoom-image").src=item.image;
   zoom.querySelector(".layout-zoom-image").alt="Floor plan "+(zoomLayoutIndex+1);
   zoom.querySelector(".layout-zoom-caption").textContent="LAYOUT "+String(zoomLayoutIndex+1).padStart(2,"0")+" / "+String(items.length).padStart(2,"0");
   const multiple=items.length>1;
   zoom.querySelectorAll(".layout-zoom-nav").forEach(btn=>btn.hidden=!multiple);
   zoom.querySelector(".layout-zoom-hint").hidden=!multiple;
  };
  const clickedIndex=Array.from(content.querySelectorAll(".layout-zoom-trigger")).indexOf(trigger);
  let zoomLayoutIndex=Math.max(0,clickedIndex);
  showZoomLayout(zoomLayoutIndex);
  zoom.classList.add("is-visible");
  zoom.setAttribute("aria-hidden","false");
 });
 const photos=Array.isArray(p.photos)?p.photos.filter(Boolean):[];
 const layouts=Array.isArray(p.layouts)?p.layouts.filter(x=>x&&x.image):[];
 const price=String(p.price||"").replace(/[^0-9.]/g,"");
 const money=price?"RM "+Number(price).toLocaleString("en-MY"):"Price on request";
 const hero=photos.length?"<div class='project-photo-strip'>"+photos.map((url,i)=>"<img src='"+safe(url)+"' alt='"+safe(p.name||"Project")+" photo "+(i+1)+"' loading='"+(i?"lazy":"eager")+"'>").join("")+"</div>":"<div class='project-photo-empty'>Project photos coming soon</div>";
 const facts=[["Developer",p.developer],["Property type",p.type],["Built-up",p.size],["Bedrooms",p.bedrooms],["Completion",p.completion]].filter(x=>x[1]);
 const factHtml=facts.length?"<div class='project-facts'>"+facts.map(x=>"<div><small>"+safe(x[0])+"</small><b>"+safe(x[1])+"</b></div>").join("")+"</div>":"";
 const tags=Array.isArray(p.tags)?p.tags:[];
 content.innerHTML=hero+"<div class='project-info'><div class='project-location'>"+safe(p.location||"Kuala Lumpur")+"</div><h2>"+safe(p.name||"Property")+"</h2><div class='project-price'>"+money+"</div><div class='project-price-caption'>Starting price</div>"+(tags.length?"<div class='project-tags'>"+tags.map(t=>"<span>"+safe(t)+"</span>").join("")+"</div>":"")+factHtml+(p.description?"<section class='project-section'><h3>About this project</h3><p>"+safe(p.description)+"</p></section>":"")+(p.usp?"<section class='project-section'><h3>Project highlights</h3><p>"+safe(p.usp)+"</p></section>":"")+(layouts.length?"<section class='project-section'><h3>Floor Plan Gallery</h3><p class='layout-swipe-hint'>Swipe left or right to explore layouts</p><div class='layout-gallery'>"+layouts.map((l,i)=>"<a href='"+safe(l.image)+"' class='layout-zoom-trigger' data-layout-image='"+safe(l.image)+"' data-layout-label='LAYOUT "+String(i+1).padStart(2,"0")+"' aria-label='Enlarge floor plan "+(i+1)+"'><img src='"+safe(l.image)+"' alt='Floor plan "+(i+1)+"' loading='lazy'><span>LAYOUT "+String(i+1).padStart(2,"0")+" · TAP TO ZOOM</span></a>").join("")+"</div></section>":"")+(p.brochure?"<a class='project-brochure' href='"+safe(p.brochure)+"' target='_blank' rel='noopener'>View project brochure <span>↗</span></a>":"")+"<section class='project-section project-transit-access'><h3>Nearby Amenities · 15-Min Walk</h3><div class='amenity-tabs' role='tablist' aria-label='Nearby amenities'><button type='button' class='amenity-tab is-active' data-amenity='transit' role='tab' aria-selected='true'>Public Transport</button><button type='button' class='amenity-tab' data-amenity='education' role='tab' aria-selected='false'>Education</button><button type='button' class='amenity-tab' data-amenity='healthcare' role='tab' aria-selected='false'>Healthcare</button><button type='button' class='amenity-tab' data-amenity='shopping' role='tab' aria-selected='false'>Shopping</button></div><div class='transit-access-results' aria-live='polite'><p>Checking nearby stations and walking routes…</p></div></section><a class='project-contact-cta' href='https://wa.me/60182057030?text="+encodeURIComponent("Hi Xaven, I'm interested in "+(p.name||"this project")+". Can you share me more details?").replace(/'/g,"%27")+"' target='_blank' rel='noopener'>Request Project Details <span>↗</span></a></div>";
 const scroller=panel.querySelector(".project-panel-content");
 scroller.addEventListener("wheel",e=>e.stopPropagation(),{passive:true});
 scroller.addEventListener("touchstart",e=>e.stopPropagation(),{passive:true});
 scroller.addEventListener("touchmove",e=>e.stopPropagation(),{passive:true});
 const amenityTabs=panel.querySelectorAll(".amenity-tab");
 amenityTabs.forEach(tab=>tab.addEventListener("click",()=>{
  amenityTabs.forEach(item=>{const active=item===tab;item.classList.toggle("is-active",active);item.setAttribute("aria-selected",String(active));});
  if(tab.dataset.amenity==="transit")renderProjectTransitAccess(p,safe,panel);
  else if(tab.dataset.amenity==="education")renderProjectEducationAccess(p,safe,panel);
  else renderProjectAmenityAccess(p,safe,panel,tab.dataset.amenity);
 }));
 renderProjectTransitAccess(p,safe,panel);
 panel.classList.add("is-open");panel.setAttribute("aria-hidden","false");document.body.classList.add("project-panel-open");
 if(map)map.scrollZoom.disable();
}
function closeProjectPanel(map){
 const panel=document.getElementById("project-panel");if(!panel)return;
 panel.classList.remove("is-open");panel.setAttribute("aria-hidden","true");document.body.classList.remove("project-panel-open");if(map)map.scrollZoom.enable();
}

async function loadPublishedProjects(map,maplibregl){
  try{
    const [{initializeApp,getApps},{getFirestore,collection,query,where,getDocs}] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js")
    ]);
    const config={apiKey:"AIzaSyANGPi5f6c9KlmFFsbkbEN2GDA_uTAWcUk",authDomain:"xaven-property-discovery.firebaseapp.com",projectId:"xaven-property-discovery",storageBucket:"xaven-property-discovery.firebasestorage.app",messagingSenderId:"681778464807",appId:"1:681778464807:web:a65d35332aa547f3a0e602",measurementId:"G-4X4PKBLK7H"};
    const app=getApps().length?getApps()[0]:initializeApp(config);
    const db=getFirestore(app);
    const snap=await getDocs(query(collection(db,"projects"),where("status","==","Published")));
    const safe=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    let count=0;
    window.__xavenProjectMarkers=[];
    snap.forEach(doc=>{
      const p=doc.data(),lat=Number(p.latitude),lng=Number(p.longitude);
      if(p.latitude===null||p.latitude===undefined||p.latitude===""||p.longitude===null||p.longitude===undefined||p.longitude===""||!Number.isFinite(lat)||!Number.isFinite(lng)||lat < -90||lat > 90||lng < -180||lng > 180)return;
      const photo=Array.isArray(p.photos)&&p.photos.length?p.photos[0]:"";
      const price=String(p.price||"").replace(/[^0-9.]/g,"");
      // Keep the geographic anchor on the red pin tip; the one-line name is only a visual label.
      // A 1x1 marker element makes its bottom-centre the exact geographic anchor.
      // The visible SVG tip is aligned to that anchor; the name label is purely decorative.
      const pin=document.createElement("button");
      pin.type="button";
      pin.className="project-map-pin";
      pin.setAttribute("aria-label",p.name||"Project");
      pin.title=p.name||"Project";
      const pinLabel=document.createElement("span");
      pinLabel.className="project-map-pin-label";
      pinLabel.textContent=p.name||"Project";
      const pinIcon=document.createElementNS("http://www.w3.org/2000/svg","svg");
      pinIcon.setAttribute("class","project-map-pin-icon");
      pinIcon.setAttribute("viewBox","0 0 24 36");
      pinIcon.setAttribute("aria-hidden","true");
      pinIcon.innerHTML="<path d='M12 0C5.37 0 0 5.37 0 12c0 8.2 12 24 12 24s12-15.8 12-24C24 5.37 18.63 0 12 0Z' fill='#e53935' stroke='#fff' stroke-width='2'/><circle cx='12' cy='12' r='4.2' fill='#fff'/>";
      pin.append(pinLabel,pinIcon);
      new maplibregl.Marker({element:pin,anchor:"bottom",pitchAlignment:"viewport",rotationAlignment:"viewport"}).setLngLat([lng,lat]).addTo(map);
      window.__xavenProjectMarkers.push({element:pin,lat,lng,name:p.name||"Project"});
      pin.addEventListener("click",()=>{
        closeProjectPanel(map);
        const targetZoom=Math.max(map.getZoom(),16.2);
        map.flyTo({center:[lng,lat],zoom:targetZoom,pitch:58,bearing:-12,duration:1250,essential:true});
        map.once("moveend",()=>openProjectPanel(p,safe,map));
      });
      count++;    });
    el("status").textContent=count?count+" published project pin"+(count===1?"":"s")+" loaded.":"No published projects with map coordinates yet.";
  }catch(e){console.error("Could not load published project pins from Firestore:",e);el("status").textContent="Project pins could not load. Check Firestore public read access.";}
}


function haversineKm(a,b){const R=6371,rad=x=>x*Math.PI/180,dLat=rad(b.lat-a.lat),dLon=rad(b.lng-a.lng),q=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.sqrt(q));}
function stationDisplayName(feature){
 const p=feature.properties||{},keys=["STATION_NAME","Station_Name","station_name","STATION","Station","station","NAME","Name","name","NAMA_STESEN","NAMA","Nama"];
 for(const k of keys)if(p[k]&&String(p[k]).trim())return String(p[k]).trim();
 const entry=Object.entries(p).find(([k,v])=>/(station|stesen|nama|name)/i.test(k)&&typeof v==="string"&&v.trim());
 return entry?entry[1].trim():"Rail Station";
}
async function renderProjectTransitAccess(project,safe,panel){
 const box=panel.querySelector(".transit-access-results");if(!box)return;
 const lat=Number(project.latitude),lng=Number(project.longitude);
 if(!Number.isFinite(lat)||!Number.isFinite(lng)){box.innerHTML="<p>Project coordinates are missing. Add latitude and longitude in Admin to calculate walking times.</p>";return;}
 if(!window.__xavenStationReady){box.innerHTML="<p>Loading nearby station data…</p>";return;}
 // Wait for the complete station load, including the separate MRT3 GeoJSON request.
 // Operational station points may arrive first; do not calculate from that partial list.
 box.innerHTML="<p>Loading all rail stations, including future MRT3…</p>";
 await window.__xavenStationReady;
 const stations=window.__xavenStationPoints||[];
 if(!stations.length){box.innerHTML="<p>Nearby station data is unavailable. Please check the rail station data source.</p>";return;}
 const origin={lat,lng};
 const candidates=stations.map(s=>({...s,straightKm:haversineKm(origin,s)})).filter(s=>s.straightKm<=2.0).sort((a,b)=>a.straightKm-b.straightKm).slice(0,40);
 if(!candidates.length){box.innerHTML="<p>No mapped rail station found nearby.</p>";return;}
 box.innerHTML="<p>Checking walking access…</p>";
 let results=[],method="estimated";
 try{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9000);
  const response=await fetch("https://valhalla1.openstreetmap.de/sources_to_targets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sources:[{lat,lng}],targets:candidates.map(s=>({lat:s.lat,lon:s.lng})),costing:"pedestrian",units:"kilometers"}),signal:controller.signal});
  clearTimeout(timeout);
  if(!response.ok)throw new Error("Walking route service HTTP "+response.status);
  const data=await response.json();
  if(data.error||!Array.isArray(data.sources_to_targets?.[0]))throw new Error(data.error||"No pedestrian route matrix returned");
  results=candidates.map((s,i)=>{const route=data.sources_to_targets[0][i];if(!route||route.time==null||route.distance==null)return null;return {...s,minutes:Math.max(1,Math.round(route.time/60)),distance:route.distance};}).filter(x=>x&&x.minutes<=15).sort((a,b)=>a.minutes-b.minutes);
  method="route";
 }catch(error){
  console.warn("Pedestrian routing unavailable:",error);
  // Keep future MRT3 access visible when the public pedestrian router is unavailable.
  // This is explicitly labelled as an estimate, never presented as a routed walk.
  results=candidates.map(s=>{const distance=s.straightKm*1.3;return {...s,distance,minutes:Math.max(1,Math.round(distance/4.5*60))};}).filter(s=>s.minutes<=15).sort((a,b)=>a.minutes-b.minutes);
 }
 // If the router responds but omits an individual MRT3 target, retain that nearby station
 // with a clearly marked estimate rather than silently dropping it.
 if(method==="route"){
  const found=new Set(results.map(s=>s.station_code||s.name));
  const missingFuture=candidates.filter(s=>s.future&&!found.has(s.station_code||s.name));
  const estimatedFuture=missingFuture.map(s=>{const distance=s.straightKm*1.3;return {...s,distance,minutes:Math.max(1,Math.round(distance/4.5*60)),estimated:true};}).filter(s=>s.minutes<=15);
  results.push(...estimatedFuture);
  results.sort((a,b)=>a.minutes-b.minutes);
 }
 if(!results.length){box.innerHTML="<p>No rail station found within the 2 km station search radius.</p>";return;}
 box.innerHTML="<ul class='transit-access-list'>"+results.map(s=>"<li><span class='transit-access-dot' style='background:"+safe(s.color)+"'></span><span class='transit-access-name'><b>"+(s.future?(s.provisional?"PROVISIONAL · ":"FUTURE MRT3 "):"")+safe(s.name)+"</b><small>"+safe(s.line)+" · "+s.distance.toFixed(2)+" km walk"+(s.estimated?" · estimated":s.future?" · route-engine distance":"")+(s.future?" · coordinate supplied by user":"")+"</small></span><strong>"+s.minutes+" min</strong></li>").join("")+"</ul><p class='transit-access-note'>"+(method==="route"?"Walking time from OpenStreetMap pedestrian routing where available. Nearby MRT3 points without a returned pedestrian route are shown as estimates using 1.3× straight-line distance and 4.5 km/h walking speed. MRT3 is a future line; station coordinates are user-supplied and do not confirm station entrance access.":"Estimated walking time based on straight-line distance with a 1.3× road-winding factor and 4.5 km/h walking speed. This is an estimate, not a verified pedestrian route. MRT3 is a future line and station coordinates are user-supplied.")+"</p>";
}
async function renderProjectEducationAccess(project,safe,panel){
 const box=panel.querySelector(".transit-access-results");if(!box)return;
 const lat=Number(project.latitude),lng=Number(project.longitude);
 if(!Number.isFinite(lat)||!Number.isFinite(lng)){box.innerHTML="<p>Project coordinates are missing. Add latitude and longitude in Admin to calculate driving times.</p>";return;}
 const radius=12000,cacheKey=lat.toFixed(4)+"|"+lng.toFixed(4);
 window.__xavenEducationGeoCache=window.__xavenEducationGeoCache||{};
 box.innerHTML="<p>Loading nearby schools and universities…</p>";
 let geo=window.__xavenEducationGeoCache[cacheKey];
 if(!geo){
  const query='[out:json][timeout:30];(node(around:'+radius+','+lat+','+lng+')[amenity~"^(school|university)$"];way(around:'+radius+','+lat+','+lng+')[amenity~"^(school|university)$"];relation(around:'+radius+','+lat+','+lng+')[amenity~"^(school|university)$"];);out center tags;';
  const endpoints=["https://overpass-api.de/api/interpreter","https://overpass.kumi.systems/api/interpreter","https://overpass.nchc.org.tw/api/interpreter"];
  let data=null,lastError="Unknown data service error";
  for(const endpoint of endpoints){
   for(const method of ["POST","GET"]){
    let timeout=null;
    try{
     const controller=new AbortController();timeout=setTimeout(()=>controller.abort(),18000);
     const url=method==="GET"?endpoint+"?data="+encodeURIComponent(query):endpoint;
     const options=method==="GET"?{method:"GET",signal:controller.signal,cache:"no-store"}:{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8"},body:"data="+encodeURIComponent(query),signal:controller.signal,cache:"no-store"};
     const response=await fetch(url,options);
     if(!response.ok)throw new Error("HTTP "+response.status);
     const parsed=await response.json();if(!Array.isArray(parsed.elements))throw new Error("Invalid OpenStreetMap response");
     data=parsed;break;
    }catch(error){lastError=endpoint+" ("+method+"): "+(error.message||"request failed");console.warn("Education data endpoint unavailable:",lastError);}
    finally{if(timeout)clearTimeout(timeout);}
   }
   if(data)break;
  }
  if(!data){box.innerHTML="<p>School and university data is temporarily unavailable. Please try again later.</p><p class='transit-access-note'>OpenStreetMap request failed after trying several data endpoints and GET/POST methods. Details: "+safe(lastError)+". The map itself is unaffected.</p>";return;}
  const features=data.elements.map(item=>{
   const tags=item.tags||{},point=item.type==="node"?[item.lon,item.lat]:item.center?[item.center.lon,item.center.lat]:null;
   if(!point||!Number.isFinite(point[0])||!Number.isFinite(point[1]))return null;
   return {type:"Feature",geometry:{type:"Point",coordinates:point},properties:{name:tags.name||tags["name:en"]||tags["name:zh"]||tags.operator||"",category:tags.amenity||"education"}};
  }).filter(feature=>feature&&feature.properties.name);
  geo={type:"FeatureCollection",features};
  window.__xavenEducationGeoCache[cacheKey]=geo;
 }
 const origin={lat:lat,lng:lng},seen=new Set();
 const candidates=geo.features.map(feature=>{
  const coords=feature.geometry.coordinates,p=feature.properties||{},placeLat=coords[1],placeLng=coords[0];
  const key=String(p.name).toLowerCase()+"|"+placeLat.toFixed(5)+"|"+placeLng.toFixed(5);
  if(seen.has(key))return null;seen.add(key);
  return {name:p.name,kind:p.category,lat:placeLat,lng:placeLng,straightKm:haversineKm(origin,{lat:placeLat,lng:placeLng})};
 }).filter(place=>place&&place.straightKm<=12).sort((a,b)=>a.straightKm-b.straightKm);
 if(!candidates.length){box.innerHTML="<p>No mapped schools or universities found within 12 km.</p><p class='transit-access-note'>Records depend on OpenStreetMap coverage; unmapped facilities will not appear.</p>";return;}
 box.innerHTML="<p>Found "+candidates.length+" mapped education places. Calculating driving times…</p>";
 const routed=[];
 for(let start=0;start<candidates.length;start+=20){
  const batch=candidates.slice(start,start+20);
  try{
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
   const response=await fetch("https://valhalla1.openstreetmap.de/sources_to_targets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sources:[{lat:lat,lon:lng}],targets:batch.map(place=>({lat:place.lat,lon:place.lng})),costing:"auto",units:"kilometers"}),signal:controller.signal});
   clearTimeout(timeout);
   if(!response.ok)throw new Error("Driving route service HTTP "+response.status);
   const result=await response.json();
   if(result.error||!Array.isArray(result.sources_to_targets?.[0]))throw new Error(result.error||"No driving route matrix");
   batch.forEach((place,index)=>{const route=result.sources_to_targets[0][index];if(route&&route.time!=null&&route.distance!=null){const minutes=Math.max(1,Math.round(route.time/60));if(minutes<=15)routed.push({...place,minutes,distance:route.distance});}});
  }catch(error){console.warn("Education driving route batch unavailable:",error);}
 }
 routed.sort((a,b)=>a.minutes-b.minutes);
 if(routed.length){
  box.innerHTML="<ul class='transit-access-list'>"+routed.map(place=>"<li><span class='amenity-access-symbol'>•</span><span class='transit-access-name'><b>"+safe(place.name)+"</b><small>"+safe(place.kind)+" · "+place.distance.toFixed(1)+" km drive</small></span><strong>"+place.minutes+" min</strong></li>").join("")+"</ul><p class='transit-access-note'>Schools and universities are sourced from OpenStreetMap. Driving times use Valhalla route estimates, not live traffic. Search radius: 12 km.</p>";
 }else{
  box.innerHTML="<p>Found "+candidates.length+" schools and universities, but no verified 15-minute driving routes were returned.</p><ul class='transit-access-list'>"+candidates.slice(0,20).map(place=>"<li><span class='amenity-access-symbol'>•</span><span class='transit-access-name'><b>"+safe(place.name)+"</b><small>"+safe(place.kind)+" · "+place.straightKm.toFixed(1)+" km straight-line</small></span><strong>—</strong></li>").join("")+"</ul><p class='transit-access-note'>Driving times are unavailable; these places are shown for reference only and are not claimed to be within a 15-minute drive.</p>";
 }
}
async function renderProjectAmenityAccess(project,safe,panel,category){
 const box=panel.querySelector(".transit-access-results");if(!box)return;
 const lat=Number(project.latitude),lng=Number(project.longitude);
 if(!Number.isFinite(lat)||!Number.isFinite(lng)){box.innerHTML="<p>Project coordinates are missing. Add latitude and longitude in Admin to calculate driving times.</p>";return;}
 const definitions={
  education:{label:"Education",filters:['["amenity"~"^(school|university)$"]']},
  healthcare:{label:"Healthcare",filters:['["amenity"="hospital"]','["healthcare"="hospital"]']},
  shopping:{label:"Shopping",filters:['["shop"="mall"]','["amenity"="marketplace"]']}
 };
 const def=definitions[category];if(!def){box.innerHTML="<p>Choose a nearby amenity category.</p>";return;}
 const cacheKey="__xavenAmenityDrive_"+category;
 if(panel[cacheKey]){box.innerHTML=panel[cacheKey];return;}
 box.innerHTML="<p>Searching nearby "+def.label.toLowerCase()+" places and calculating driving routes…</p>";
 const radius=12000;
 const blocks=def.filters.map(filter=>"node(around:"+radius+","+lat+","+lng+")"+filter+";way(around:"+radius+","+lat+","+lng+")"+filter+";relation(around:"+radius+","+lat+","+lng+")"+filter+";").join("");
 const query="[out:json][timeout:30];("+blocks+");out center tags;";
 let elements=[];
 try{
  const response=await fetch("https://overpass-api.de/api/interpreter",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8"},body:"data="+encodeURIComponent(query)});
  if(!response.ok)throw new Error("Nearby place data HTTP "+response.status);
  const data=await response.json();elements=Array.isArray(data.elements)?data.elements:[];
 }catch(error){
  console.warn("Nearby amenity lookup unavailable:",error);
  box.innerHTML="<p>Nearby place data is temporarily unavailable. Please try again in a moment.</p>";return;
 }
 const seen=new Set(),origin={lat:lat,lng:lng};
 let candidates=elements.map(el=>{
  const tags=el.tags||{},point=el.type==="node"?{lat:el.lat,lng:el.lon}:el.center?{lat:el.center.lat,lng:el.center.lon}:null;
  if(!point||!Number.isFinite(point.lat)||!Number.isFinite(point.lng))return null;
  const name=tags.name||tags["name:en"]||tags["name:zh"]||tags.brand||tags.operator;
  if(!name)return null;
  const key=String(name).toLowerCase()+"|"+point.lat.toFixed(5)+"|"+point.lng.toFixed(5);
  if(seen.has(key))return null;seen.add(key);
  return {name:name,lat:point.lat,lng:point.lng,straightKm:haversineKm(origin,point),kind:tags.amenity||tags.healthcare||tags.building||tags.landuse||tags.shop||"place"};
 }).filter(x=>x&&x.straightKm<=12).sort((a,b)=>a.straightKm-b.straightKm).slice(0,60);
 if(!candidates.length){box.innerHTML="<p>No mapped "+def.label.toLowerCase()+" places found in the nearby search area.</p><p class='transit-access-note'>Search radius: 12 km. Place records depend on OpenStreetMap coverage; some facilities may not yet be mapped.</p>";panel[cacheKey]=box.innerHTML;return;}
 box.innerHTML="<p>Calculating 15-minute driving access for "+candidates.length+" nearby places…</p>";
 let results=[];
 try{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
  const response=await fetch("https://valhalla1.openstreetmap.de/sources_to_targets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sources:[{lat:lat,lon:lng}],targets:candidates.map(s=>({lat:s.lat,lon:s.lng})),costing:"auto",units:"kilometers"}),signal:controller.signal});
  clearTimeout(timeout);
  if(!response.ok)throw new Error("Driving route service HTTP "+response.status);
  const data=await response.json();
  if(data.error||!Array.isArray(data.sources_to_targets?.[0]))throw new Error(data.error||"No driving route matrix");
  results=candidates.map((place,i)=>{const route=data.sources_to_targets[0][i];return !route||route.time==null||route.distance==null?null:{...place,minutes:Math.max(1,Math.round(route.time/60)),distance:route.distance};}).filter(x=>x&&x.minutes<=15).sort((a,b)=>a.minutes-b.minutes);
 }catch(error){
  console.warn("Driving routing unavailable for nearby amenities:",error);
  box.innerHTML="<p>Nearby places were found, but the driving-time service is temporarily unavailable. Please try again later.</p><p class='transit-access-note'>Driving times are not replaced with straight-line estimates, so the results won't show misleading travel times.</p>";return;
 }
 if(!results.length){box.innerHTML="<p>No "+def.label.toLowerCase()+" places found within a 15-minute drive.</p><p class='transit-access-note'>Search area: 12 km. Driving time is route-based; traffic conditions and live congestion are not included.</p>";panel[cacheKey]=box.innerHTML;return;}
 box.innerHTML="<ul class='transit-access-list'>"+results.map(place=>"<li><span class='amenity-access-symbol'>•</span><span class='transit-access-name'><b>"+safe(place.name)+"</b><small>"+safe(place.kind)+" · "+place.distance.toFixed(1)+" km drive</small></span><strong>"+place.minutes+" min</strong></li>").join("")+"</ul><p class='transit-access-note'>Driving time and distance are calculated using Valhalla's car-routing model. These are route estimates, not live traffic predictions. Nearby place records are sourced from OpenStreetMap and may be incomplete. Search radius: 12 km.</p>";
 panel[cacheKey]=box.innerHTML;
}
async function loadTransitNetwork(map){
 window.__xavenStationPoints=[];
 let resolveStations;
 window.__xavenStationReady=new Promise(resolve=>{resolveStations=resolve;});
 const base="https://services5.arcgis.com/2ZRAaoTSJbQ20ceg/arcgis/rest/services/SELANGOR_RAILWAY_MAP/FeatureServer/";
 const queryLayer=async id=>{
  const url=base+id+"/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&f=json";
  const response=await fetch(url,{mode:"cors",cache:"no-store"});
  if(!response.ok)throw new Error("ArcGIS layer "+id+" HTTP "+response.status);
  const data=await response.json();
  if(data.error)throw new Error("ArcGIS layer "+id+": "+(data.error.message||"query error"));
  return data;
 };
 const stations=[
  {id:0,name:"KTM Komuter",color:"#174A8B"},{id:1,name:"LRT Ampang",color:"#F58220"},
  {id:2,name:"LRT Sri Petaling",color:"#7A263A"},{id:3,name:"LRT Kelana Jaya",color:"#E31B5D"},
  {id:4,name:"KLIA Transit",color:"#20A6A6"},{id:5,name:"KL Monorail",color:"#8CC63E"},
  {id:6,name:"MRT Kajang",color:"#00843D"},{id:7,name:"LRT Shah Alam",color:"#39A9DB"},
  {id:8,name:"MRT Putrajaya",color:"#F2C500"}
 ];
 const lines=[
  {id:9,name:"KTM Komuter",color:"#174A8B"},{id:10,name:"LRT Ampang",color:"#F58220"},
  {id:11,name:"LRT Sri Petaling",color:"#7A263A"},{id:12,name:"LRT Kelana Jaya",color:"#E31B5D"},
  {id:13,name:"KLIA Transit",color:"#20A6A6"},{id:14,name:"KL Monorail",color:"#8CC63E"},
  {id:15,name:"MRT Kajang",color:"#00843D"},{id:16,name:"LRT Shah Alam",color:"#39A9DB"},
  {id:17,name:"MRT Putrajaya",color:"#F2C500"}
 ];
 const control=document.createElement("section");control.className="transit-control";
 control.innerHTML="<button type='button' class='transit-toggle' aria-expanded='false'><span class='transit-toggle-dot'></span> RAIL NETWORK & STATIONS <span class='transit-chevron'>⌄</span></button><div class='transit-list' hidden></div>";
 const host=document.querySelector(".map-panel");if(host)host.appendChild(control);
 const list=control.querySelector(".transit-list"),toggle=control.querySelector(".transit-toggle");
 toggle.addEventListener("click",()=>{const open=toggle.getAttribute("aria-expanded")!=="true";toggle.setAttribute("aria-expanded",String(open));list.hidden=!open;});
 const labelLayer=(map.getStyle().layers||[]).find(x=>x.type==="symbol"&&x.layout?.["text-field"]);
 const toGeoJSON=data=>({type:"FeatureCollection",features:(data.features||[]).map(f=>{
  const g=f.geometry||{},a=f.attributes||{};let geometry=null;
  if(Number.isFinite(g.x)&&Number.isFinite(g.y))geometry={type:"Point",coordinates:[g.x,g.y]};
  else if(Array.isArray(g.points))geometry={type:"MultiPoint",coordinates:g.points};
  else if(Array.isArray(g.paths))geometry={type:g.paths.length===1?"LineString":"MultiLineString",coordinates:g.paths.length===1?g.paths[0]:g.paths};
  else if(Array.isArray(g.rings))geometry={type:"Polygon",coordinates:g.rings};
  return {type:"Feature",geometry,properties:a};
 }).filter(f=>f.geometry)});
 const stationPromises=stations.map(async station=>{
  const raw=await queryLayer(station.id),geo=toGeoJSON(raw),points=[];
  for(const feature of geo.features){const g=feature.geometry,coords=g.type==="Point"?[g.coordinates]:g.type==="MultiPoint"?g.coordinates:[];
   for(const c of coords)if(Number.isFinite(c[0])&&Number.isFinite(c[1]))points.push({lat:c[1],lng:c[0],name:stationDisplayName(feature),line:station.name,color:station.color});
  }
  return {station,geo,points};
 });
 // Station records load independently and in parallel; project-card calculations do not wait for route drawing.
 Promise.allSettled(stationPromises).then(async results=>{
  const failed=[];
  for(let i=0;i<results.length;i++){
   const result=results[i];if(result.status!=="fulfilled"){failed.push(stations[i].name);console.warn("Station data failed:",stations[i].name,result.reason);continue;}
   const {station,geo,points}=result.value;window.__xavenStationPoints.push(...points);
   try{
    const sourceId="xaven-stations-"+station.id;map.addSource(sourceId,{type:"geojson",data:geo});
    const circleId=sourceId+"-dots",textId=sourceId+"-labels";
    map.addLayer({id:circleId,type:"circle",source:sourceId,minzoom:9.5,paint:{"circle-radius":["interpolate",["linear"],["zoom"],9.5,3,12,4.5,15,6],"circle-color":station.color,"circle-stroke-color":"#fff","circle-stroke-width":2}},labelLayer?.id);
    map.addLayer({id:textId,type:"symbol",source:sourceId,minzoom:11.5,layout:{"text-field":["coalesce",["get","STATION_NAME"],["get","Station_Name"],["get","station_name"],["get","STATION"],["get","Station"],["get","station"],["get","NAME"],["get","Name"],["get","name"],["get","NAMA_STESEN"],["get","NAMA"],["get","Nama"],"Station"],"text-font":["Noto Sans Regular"],"text-size":["interpolate",["linear"],["zoom"],11.5,9,14,11,17,12],"text-offset":[0,1.15],"text-anchor":"top","text-allow-overlap":false},paint:{"text-color":"#24313b","text-halo-color":"#fff","text-halo-width":2.2}},labelLayer?.id);
   }catch(e){console.warn("Station map layer display failed:",station.name,e);}
   const row=document.createElement("label");row.className="transit-row";
   const swatch=document.createElement("span");swatch.className="transit-swatch station-dot";swatch.style.background=station.color;
   const name=document.createElement("span");name.textContent=station.name+" Stations";
   const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.checked=true;checkbox.addEventListener("change",()=>{for(const id of [circleId,textId])if(map.getLayer(id))map.setLayoutProperty(id,"visibility",checkbox.checked?"visible":"none");});
   row.append(swatch,name,checkbox);list.appendChild(row);
  }
  // Load the maintained MRT3 station dataset. Coordinates are explicitly marked approximate.
  try{
   const mrtResponse=await fetch("./mrt3_stations.geojson?v=20261129-1",{cache:"no-store"});
   if(!mrtResponse.ok)throw new Error("MRT3 station dataset HTTP "+mrtResponse.status);
   const mrtData=await mrtResponse.json();
   const mrtPoints=(mrtData.features||[]).filter(f=>f.geometry?.type==="Point").map(f=>{
    const [lng,lat]=f.geometry.coordinates,p=f.properties||{};
    return {lat,lng,name:p.station_name,line:"MRT3 (Future)",color:"#5554C8",future:true,provisional:p.status==="provisional",station_code:p.station_code,coordinate_accuracy:p.coordinate_accuracy||"user_supplied_google_maps",source:p.source};
   });
   window.__xavenStationPoints.push(...mrtPoints);
   const mrtSource="xaven-mrt3-stations";
   map.addSource(mrtSource,{type:"geojson",data:mrtData});
   map.addLayer({id:mrtSource+"-dots",type:"circle",source:mrtSource,minzoom:9,paint:{"circle-radius":["interpolate",["linear"],["zoom"],9,3.5,12,5,16,7],"circle-color":"#5554C8","circle-stroke-color":"#fff","circle-stroke-width":2.2}});
   map.addLayer({id:mrtSource+"-labels",type:"symbol",source:mrtSource,minzoom:11.2,layout:{"text-field":["case",["==",["get","status"],"provisional"],["concat","PROVISIONAL · ",["get","station_name"]],["concat","FUTURE MRT3 ",["get","station_name"]]],"text-font":["Noto Sans Regular"],"text-size":["interpolate",["linear"],["zoom"],11.2,8,14,10,17,11],"text-offset":[0,1.2],"text-anchor":"top","text-allow-overlap":false},paint:{"text-color":"#4949A9","text-halo-color":"#fff","text-halo-width":2.4}});
   const row=document.createElement("label");row.className="transit-row";
   const swatch=document.createElement("span");swatch.className="transit-swatch station-dot";swatch.style.background="#5554C8";
   const name=document.createElement("span");name.textContent="FUTURE MRT3 Stations ("+mrtPoints.length+" mapped · 4 provisional)";
   const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.checked=true;checkbox.addEventListener("change",()=>{for(const id of [mrtSource+"-dots",mrtSource+"-labels"])if(map.getLayer(id))map.setLayoutProperty(id,"visibility",checkbox.checked?"visible":"none");});
   row.append(swatch,name,checkbox);list.insertBefore(row,list.firstChild);
   window.__xavenMrt3StationCount=mrtPoints.length;
  }catch(e){console.warn("MRT3 station data unavailable:",e);window.__xavenMrt3StationCount=0;}
  const foot=document.createElement("div");foot.className="transit-foot";
  foot.textContent=window.__xavenStationPoints.length+" station locations loaded"+(failed.length?" · Failed: "+failed.join(", "):"");
  list.appendChild(foot);
  window.__xavenStationLoadError=failed.length?failed.join(", "):"";
  resolveStations();
 });
 // Draw line geometry independently; line failures cannot block station data.
 (async()=>{
  for(const line of lines){try{
   const raw=await queryLayer(line.id),geo=toGeoJSON(raw);if(!geo.features.length)throw new Error("No line geometry");
   const sourceId="xaven-transit-"+line.id;map.addSource(sourceId,{type:"geojson",data:geo});
   map.addLayer({id:sourceId+"-line",type:"line",source:sourceId,paint:{"line-color":line.color,"line-width":["interpolate",["linear"],["zoom"],8,2.2,12,3.6,16,5.2],"line-opacity":line.planned?.9:.96,...(line.planned?{"line-dasharray":[2,1.5]}:{})}},labelLayer?.id);
   const row=document.createElement("label");row.className="transit-row";const swatch=document.createElement("span");swatch.className="transit-swatch";swatch.style.background=line.color;
   const name=document.createElement("span");name.textContent=line.name;const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.checked=true;checkbox.addEventListener("change",()=>map.setLayoutProperty(sourceId+"-line","visibility",checkbox.checked?"visible":"none"));
   row.append(swatch,name,checkbox);list.insertBefore(row,list.firstChild);
  }catch(e){console.warn("Rail line failed:",line.name,e);}}
  // Render the existing GIS-provided MRT3 corridor as an indicative future alignment.
  try{
   const raw=await queryLayer(18),geo=toGeoJSON(raw);if(!geo.features.length)throw new Error("No MRT3 route geometry returned");
   const sourceId="xaven-mrt3-future-route";map.addSource(sourceId,{type:"geojson",data:geo});
   map.addLayer({id:sourceId+"-line",type:"line",source:sourceId,paint:{"line-color":"#5554C8","line-width":["interpolate",["linear"],["zoom"],8,2.5,12,4,16,5.5],"line-opacity":.88,"line-dasharray":[2.2,1.4]}},labelLayer?.id);
   const row=document.createElement("label");row.className="transit-row";const swatch=document.createElement("span");swatch.className="transit-swatch";swatch.style.background="#5554C8";
   const name=document.createElement("span");name.textContent="FUTURE MRT3 · Indicative alignment";
   const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.checked=true;checkbox.addEventListener("change",()=>map.setLayoutProperty(sourceId+"-line","visibility",checkbox.checked?"visible":"none"));
   row.append(swatch,name,checkbox);list.insertBefore(row,list.firstChild);
   window.__xavenMrt3RouteLoaded=true;
  }catch(e){console.warn("MRT3 indicative route unavailable:",e);window.__xavenMrt3RouteLoaded=false;}
  const divider=document.createElement("div");divider.className="transit-subhead";divider.textContent="STATIONS";list.insertBefore(divider,list.querySelector(".transit-row")?.nextSibling||null);
 })();
}
})();