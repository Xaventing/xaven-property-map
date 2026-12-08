/**
 * Xaven Property API — Cloudflare Worker
 * Deploy as a Worker and bind api.xavenproperty.com/* to it.
 * No secrets required. Uses edge cache for OSM POI responses.
 */
const ORIGINS = new Set(["https://xavenproperty.com", "https://www.xavenproperty.com"]);
const OVERPASS = [
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.vk.com/osm/tools/overpass/api/",
  "https://overpass-api.de/api/interpreter"
];
const ROUTER = "https://valhalla1.openstreetmap.de/sources_to_targets";
const GEOCODER = "https://nominatim.openstreetmap.org/search";

function cors(origin) {
  const allowed = ORIGINS.has(origin) ? origin : "https://xavenproperty.com";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(data, status=200, origin="") {
  return new Response(JSON.stringify(data), {status, headers:{
    "Content-Type":"application/json; charset=utf-8",
    "Cache-Control":"no-store",
    ...cors(origin)
  }});
}
function validPoint(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}
function queryFor(category, lat, lon) {
  const radius = 12000;
  const filters = {
    education: ['["amenity"~"^(school|university)$"]'],
    healthcare: ['["amenity"="hospital"]','["healthcare"="hospital"]'],
    shopping: ['["shop"="mall"]','["amenity"="marketplace"]']
  }[category];
  if (!filters) return null;
  const clauses = filters.flatMap(f => ["node","way","relation"].map(type => type+"(around:"+radius+","+lat+","+lon+")"+f));
  return "[out:json][timeout:35];("+clauses.join(";")+";);out center tags;";
}
async function fetchOverpass(query) {
  const failures = [];
  for (const endpoint of OVERPASS) {
    for (const method of ["POST","GET"]) {
      try {
        const url = method === "GET" ? endpoint+"?data="+encodeURIComponent(query) : endpoint;
        const init = method === "GET"
          ? {method:"GET", headers:{"Accept":"application/json"}, signal:AbortSignal.timeout(30000)}
          : {method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8","Accept":"application/json"}, body:"data="+encodeURIComponent(query), signal:AbortSignal.timeout(30000)};
        const response = await fetch(url, init);
        if (!response.ok) throw new Error("HTTP "+response.status);
        const data = await response.json();
        if (!Array.isArray(data.elements)) throw new Error("Invalid Overpass response");
        return data;
      } catch (e) {
        failures.push(endpoint+" "+method+": "+(e.message||"request failed"));
      }
    }
  }
  throw new Error(failures.join(" | "));
}
function distanceKm(a,b) {
  const rad=x=>x*Math.PI/180, R=6371;
  const dLat=rad(b.lat-a.lat),dLon=rad(b.lon-a.lon);
  const q=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;
  return 2*R*Math.asin(Math.sqrt(q));
}
async function loadNearby(url, origin) {
  const lat=Number(url.searchParams.get("lat")), lon=Number(url.searchParams.get("lon"));
  const category=url.searchParams.get("category");
  if (!validPoint(lat,lon)) return json({error:"Valid lat and lon are required"},400,origin);
  if (!["education","healthcare","shopping"].includes(category)) return json({error:"Unsupported category"},400,origin);
  const cacheUrl=new URL(url);cacheUrl.searchParams.sort();
  const cacheKey=new Request(cacheUrl.toString(),{method:"GET"});
  const cache= caches.default;
  const cached=await cache.match(cacheKey);
  if(cached){const headers=new Headers(cached.headers);Object.entries(cors(origin)).forEach(([k,v])=>headers.set(k,v));return new Response(cached.body,{status:cached.status,headers});}
  const query=queryFor(category,lat,lon);
  try{
    const data=await fetchOverpass(query);
    const unique=new Map();
    for(const item of data.elements||[]){
      const tags=item.tags||{};
      const point=item.type==="node"?{lat:item.lat,lon:item.lon}:item.center?{lat:item.center.lat,lon:item.center.lon}:null;
      const name=tags.name||tags["name:en"]||tags["name:zh"]||tags.operator;
      if(!point||!name||!validPoint(point.lat,point.lon))continue;
      const key=String(name).toLowerCase()+"|"+point.lat.toFixed(5)+"|"+point.lon.toFixed(5);
      unique.set(key,{name:String(name),kind:tags.amenity||tags.shop||tags.healthcare||category,lat:point.lat,lon:point.lon,straightKm:distanceKm({lat,lon},point)});
    }
    const candidates=[...unique.values()].filter(p=>p.straightKm<=12).sort((a,b)=>a.straightKm-b.straightKm);
    const routed=[];
    for(let i=0;i<candidates.length;i+=20){
      const batch=candidates.slice(i,i+20);
      try{
        const response=await fetch(ROUTER,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
          sources:[{lat,lon}],targets:batch.map(p=>({lat:p.lat,lon:p.lon})),costing:"auto",units:"kilometers"
        }),signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw new Error("Routing HTTP "+response.status);
        const result=await response.json();
        const routes=result.sources_to_targets?.[0]||[];
        batch.forEach((p,index)=>{const r=routes[index];if(r&&r.time!=null&&r.distance!=null){const minutes=Math.max(1,Math.round(r.time/60));if(minutes<=15)routed.push({...p,minutes,distance:r.distance});}});
      }catch(e){/* retain POI record; never invent a drive time */}
    }
    routed.sort((a,b)=>a.minutes-b.minutes);
    const payload={category,origin:{lat,lon},searchRadiusKm:12,driveTimeLimitMinutes:15,places:routed,matchedCount:candidates.length,generatedAt:new Date().toISOString(),routing:"Valhalla estimates; not live traffic"};
    const response=new Response(JSON.stringify(payload),{headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=3600, s-maxage=86400",...cors(origin)}});
    await cache.put(cacheKey,response.clone());
    return response;
  }catch(e){return json({error:"POI data service unavailable",detail:e.message},503,origin);}
}
async function geocode(url, origin) {
  const q=(url.searchParams.get("q")||"").trim();
  if(q.length<4||q.length>180)return json({error:"Enter a project address or place name"},400,origin);
  const key=new Request("https://xaven-geocode-cache.invalid/"+encodeURIComponent(q.toLowerCase()));
  const cached=await caches.default.match(key);
  if(cached){const headers=new Headers(cached.headers);Object.entries(cors(origin)).forEach(([k,v])=>headers.set(k,v));return new Response(cached.body,{headers});}
  try{
    const response=await fetch(GEOCODER+"?format=jsonv2&limit=1&countrycodes=my&q="+encodeURIComponent(q),{
      headers:{"Accept":"application/json","User-Agent":"XavenPropertyMap/1.0 (project address lookup)"},
      signal:AbortSignal.timeout(12000)
    });
    if(!response.ok)throw new Error("Geocoding HTTP "+response.status);
    const rows=await response.json();
    if(!rows.length)return json({error:"No matching address found. Refine the address or select the pin on the map."},404,origin);
    const result={latitude:Number(rows[0].lat),longitude:Number(rows[0].lon),displayName:rows[0].display_name};
    const out=new Response(JSON.stringify(result),{headers:{"Content-Type":"application/json","Cache-Control":"public, max-age=86400",...cors(origin)}});
    await caches.default.put(key,out.clone());return out;
  }catch(e){return json({error:"Address lookup failed",detail:e.message},503,origin);}
}
export default {
 async fetch(request) {
  const url=new URL(request.url),origin=request.headers.get("Origin")||"";
  if(request.method==="OPTIONS")return new Response(null,{headers:cors(origin)});
  if(request.method!=="GET")return json({error:"Method not allowed"},405,origin);
  if(url.pathname==="/health")return json({ok:true,service:"Xaven Property API",version:"1.1"},200,origin);
  if(url.pathname==="/geocode")return geocode(url,origin);
  if(url.pathname==="/nearby")return loadNearby(url,origin);
  return json({error:"Not found"},404,origin);
 }
};
