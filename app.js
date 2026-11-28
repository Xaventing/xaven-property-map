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
  map.on("load",()=>{firstMapLoad=true;hideError();try{const source=map.getStyle().sources?.openmaptiles;if(source&&!map.getLayer("xaven-3d-buildings")){const label=(map.getStyle().layers||[]).find(x=>x.type==="symbol"&&x.layout?.["text-field"]);map.addLayer({id:"xaven-3d-buildings",source:"openmaptiles","source-layer":"building",type:"fill-extrusion",minzoom:13.5,paint:{"fill-extrusion-color":["interpolate",["linear"],["coalesce",["get","render_height"],8],0,"#dce3e9",80,"#b9c8d5",180,"#9fb3c4"],"fill-extrusion-height":["interpolate",["linear"],["zoom"],13.5,0,14.5,["coalesce",["get","render_height"],8]],"fill-extrusion-base":["coalesce",["get","render_min_height"],0],"fill-extrusion-opacity":.88}},label?.id);}}catch(e){console.warn("3D building layer skipped:",e);}new maplibregl.Marker({color:"#246bfe"}).setLngLat(center).setPopup(new maplibregl.Popup({offset:22}).setHTML("<b>Kuala Lumpur</b><br><small>Property listings will be added in Phase 2</small>")).addTo(map); loadPublishedProjects(map,maplibregl);});
  map.on("error",event=>{const message=event?.error?.message||"A map resource failed to load.";console.error("MapLibre resource error:",event.error||event);if(!firstMapLoad)showError(message);});
  const areas={"klcc":[[101.7117,3.1579],15.3],"mont kiara":[[101.6505,3.1655],14.8],"bangsar":[[101.668,3.129],14.8],"bukit bintang":[[101.71,3.1466],15.2],"cheras":[[101.741,3.106],14.2],"setapak":[[101.711,3.202],14.2],"wangsa maju":[[101.735,3.205],14.4],"sentul":[[101.695,3.176],14.4],"kuala lumpur city centre":[center,13.8]};
  function view(v){map.easeTo({pitch:v==="3d"?58:0,bearing:v==="3d"?-12:0,duration:800});document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===v));}
  function reset(){map.flyTo({center,zoom,pitch:58,bearing:-12,duration:1000});view("3d");el("search").value="";el("clear").hidden=true;el("status").textContent="Try KLCC, Mont Kiara or Bangsar.";}
  document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>view(b.dataset.view)));
  el("reset").onclick=reset;el("overview").onclick=reset;
  const search=()=>{const q=el("search").value.trim().toLowerCase();el("clear").hidden=!q;if(!q)return;const a=areas[q];if(!a){el("status").textContent="Not found in this starter search. Try a suggested area.";return;}map.flyTo({center:a[0],zoom:a[1],pitch:58,bearing:-12,duration:950});el("status").textContent="Showing "+q.replace(/\\b\\w/g,c=>c.toUpperCase())+".";};
  el("search").addEventListener("keydown",e=>{if(e.key==="Enter")search();});el("search").addEventListener("input",()=>{el("clear").hidden=!el("search").value.trim();});el("clear").onclick=()=>{el("search").value="";el("clear").hidden=true;el("status").textContent="Try KLCC, Mont Kiara or Bangsar.";};
}).catch(e=>{console.error("Map style initialization failed:",e);showError(e.message||"Could not fetch the map style.");});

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
    snap.forEach(doc=>{
      const p=doc.data(),lat=Number(p.latitude),lng=Number(p.longitude);
      if(p.latitude===null||p.latitude===undefined||p.latitude===""||p.longitude===null||p.longitude===undefined||p.longitude===""||!Number.isFinite(lat)||!Number.isFinite(lng)||lat < -90||lat > 90||lng < -180||lng > 180)return;
      const photo=Array.isArray(p.photos)&&p.photos.length?p.photos[0]:"";
      const price=String(p.price||"").replace(/[^0-9.]/g,"");
      const html="<div style='min-width:190px;color:#191919'>"+(photo?"<img src='"+safe(photo)+"' style='width:100%;height:100px;object-fit:cover;border-radius:5px;margin-bottom:7px'>":"")+"<b>"+safe(p.name||"Property")+"</b><div style='font-size:11px;margin-top:5px'>"+safe(p.location||"")+"</div><div style='font-weight:700;margin-top:6px'>"+(price?"Starting RM "+Number(price).toLocaleString("en-MY"):"Price on request")+"</div>"+(p.developer?"<div style='font-size:11px;margin-top:4px'>"+safe(p.developer)+"</div>":"")+(Array.isArray(p.layouts)&&p.layouts.length?"<div style='margin-top:10px;border-top:1px solid #e5e0d7;padding-top:8px;font-weight:700;font-size:12px'>Available Layouts</div>"+p.layouts.map((l,i)=>"<div style='display:flex;gap:8px;align-items:center;margin-top:8px'>"+(l.image?"<img src='"+safe(l.image)+"' style='width:66px;height:52px;object-fit:contain;background:#f5f3ef;border-radius:4px'>":"")+"<div style='font-size:11px'><b>"+safe(l.name||("Layout "+(i+1)))+"</b><div>"+safe(l.size||"")+(l.bedrooms?" · "+safe(l.bedrooms):"")+"</div>"+(l.price?"<b>RM "+Number(l.price).toLocaleString("en-MY")+"</b>":"")+"</div></div>").join(""):"")+(p.brochure?"<a href='"+safe(p.brochure)+"' target='_blank' rel='noopener' style='display:inline-block;margin-top:8px;color:#8a642d'>View brochure ↗</a>":"")+"</div>";
      new maplibregl.Marker({color:"#c49a48"}).setLngLat([lng,lat]).setPopup(new maplibregl.Popup({offset:24,maxWidth:"280px"}).setHTML(html)).addTo(map);count++;
    });
    el("status").textContent=count?count+" published project pin"+(count===1?"":"s")+" loaded.":"No published projects with map coordinates yet.";
  }catch(e){console.error("Could not load published project pins from Firestore:",e);el("status").textContent="Project pins could not load. Check Firestore public read access.";}
}
})();