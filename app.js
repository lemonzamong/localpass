/* 로컬패스 LocalPass — 한국조폐공사 지역사랑상품권 공공데이터 기반 이동약자 친화 상권 안내 */
(function(){
"use strict";
const D = window.LP_DATA;
const LS_KEY = "localpass_reports_v1";

/* ---------- 사용자 제보 병합 (localStorage) ---------- */
function loadReports(){ try{return JSON.parse(localStorage.getItem(LS_KEY))||{}}catch(e){return {}} }
function saveReports(r){ try{localStorage.setItem(LS_KEY, JSON.stringify(r))}catch(e){} }
function applyReports(){
  const r = loadReports();
  D.merchants.forEach(m=>{
    if(r[m.id]){
      m.access = Object.assign({}, m.access, r[m.id], {verified:true, source:"사용자 제보", verifiedAt:r[m.id]._at||m.access.verifiedAt});
    }
  });
}
applyReports();

/* ---------- 거리 계산 ---------- */
function dist(aLat,aLng,bLat,bLng){
  const R=6371000, t=x=>x*Math.PI/180;
  const dLat=t(bLat-aLat), dLng=t(bLng-aLng);
  const s=Math.sin(dLat/2)**2 + Math.cos(t(aLat))*Math.cos(t(bLat))*Math.sin(dLng/2)**2;
  return 2*R*Math.asin(Math.sqrt(s));
}
const won = n => n.toLocaleString("ko-KR");

/* ---------- DOM ---------- */
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const views = {home:$("#view-home"),list:$("#view-list"),detail:$("#view-detail"),report:$("#view-report"),admin:$("#view-admin")};
let mapObj=null, mapMarkers=[], curFilter={}, curList=[], reportTargetId=null;
const ROOT={home:1,list:1,admin:1}; let curView="home";

function show(v){
  curView=v;
  Object.entries(views).forEach(([k,el])=>el.hidden = k!==v);
  $("#backBtn").hidden = !!ROOT[v];
  $$(".tabbar button").forEach(b=>b.classList.toggle("active", b.dataset.nav===v));
  window.scrollTo(0,0);
  $("#main").focus({preventScroll:true});
  if(v==="admin") renderDash();
}
function goBack(){
  if(curView==="report"){ reportTargetId?openDetail(reportTargetId):show("list"); }
  else if(curView==="detail"){ show("list"); }
  else show("home");
}

/* ---------- HOME ---------- */
function initHome(){
  const dongs=[...new Set(D.merchants.map(m=>m.dong))];
  const sel=$("#fDong"); dongs.forEach(d=>{const o=document.createElement("option");o.value=d;o.textContent=d;sel.appendChild(o)});
  // stats
  const tot=D.merchants.length;
  const acc=D.merchants.filter(m=>m.access.wheelchair===true).length;
  const verp=Math.round(D.merchants.filter(m=>m.access.verified).length/tot*100);
  $("#homeStats").innerHTML =
    stat(tot,"상품권 가맹점")+stat(acc,"휠체어 접근")+stat(verp+"%","접근성 확인");
  renderReco();
}
const stat=(b,s)=>`<div class="stat"><b>${b}</b><span>${s}</span></div>`;

function recoFor(fac){
  return D.merchants
    .map(m=>({m, d:dist(fac.lat,fac.lng,m.lat,m.lng)}))
    .filter(x=>x.d<=600 && x.m.access.wheelchair===true)
    .sort((a,b)=>b.m.payCount-a.m.payCount);
}
function renderReco(){
  const host=$("#recoList"); host.innerHTML="";
  D.facilities.slice(0,3).forEach(fac=>{
    const hits=recoFor(fac);
    const top=hits[0];
    const div=document.createElement("div"); div.className="reco-item";
    div.innerHTML=`<h3>${fac.name} <span class="chip">${fac.type}</span></h3>
      <p>반경 600m · 상품권 + 휠체어 접근 가맹점 <b>${hits.length}곳</b>${top?` · 추천: ${top.m.name}`:""}</p>`;
    if(hits.length){div.style.cursor="pointer";
      div.onclick=()=>{curFilter={near:fac.name}; curList=hits.map(h=>h.m); openList(`${fac.name} 주변`);};}
    host.appendChild(div);
  });
}

/* ---------- FILTER + LIST ---------- */
function runFilter(){
  const dong=$("#fDong").value, cat=$("#fCat").value;
  const wheel=$("#fWheel").checked, step=$("#fStep").checked, ver=$("#fVerified").checked;
  curFilter={dong,cat,wheel,step,ver};
  curList = D.merchants.filter(m=>{
    if(dong&&m.dong!==dong) return false;
    if(cat&&m.catMajor!==cat) return false;
    if(wheel&&m.access.wheelchair!==true) return false;
    if(step&&m.access.stepFree!==true) return false;
    if(ver&&!m.access.verified) return false;
    return true;
  }).sort((a,b)=>b.payCount-a.payCount);
  openList();
}
function openList(label){
  $("#resultCount").textContent = `${curList.length}곳`+(label?` · ${label}`:"");
  renderListItems();
  setListTab("list");
  show("list");
}
function accChips(m){
  const a=m.access; let h="";
  h+=`<span class="chip gift">상품권</span>`;
  if(!a.verified){ h+=`<span class="chip unk">접근성 미확인</span>`; return h; }
  h+= a.wheelchair? `<span class="chip ok">♿ 휠체어 가능</span>` : `<span class="chip no">휠체어 어려움</span>`;
  if(a.stepFree) h+=`<span class="chip ok">단차 없음</span>`;
  if(a.ramp) h+=`<span class="chip ok">경사로</span>`;
  return h;
}
function renderListItems(){
  const ul=$("#merchantList"); ul.innerHTML="";
  if(!curList.length){ ul.innerHTML=`<li class="empty">조건에 맞는 가맹점이 없습니다.<br>필터를 완화해 보세요.</li>`; return; }
  curList.forEach(m=>{
    const li=document.createElement("li");
    const btn=document.createElement("button"); btn.className="m-card";
    btn.innerHTML=`<div class="m-icon">${m.icon}</div>
      <div class="m-body">
        <h3>${m.name}</h3>
        <div class="m-meta">${m.catMinor} · ${m.dong}</div>
        <div class="m-tags">${accChips(m)}</div>
        <div class="m-pay">최근월 결제 <b>${m.payCount}건</b> · ${won(m.payAmount)}원</div>
      </div>`;
    btn.onclick=()=>openDetail(m.id);
    li.appendChild(btn); ul.appendChild(li);
  });
}
function setListTab(which){
  const mapOn=which==="map";
  $("#tabMap").classList.toggle("active",mapOn); $("#tabMap").setAttribute("aria-selected",mapOn);
  $("#tabList").classList.toggle("active",!mapOn); $("#tabList").setAttribute("aria-selected",!mapOn);
  $("#mapWrap").hidden=!mapOn; $("#merchantList").hidden=mapOn;
  if(mapOn) renderMap();
}
function renderMap(){
  if(!mapObj){
    mapObj=L.map("map",{scrollWheelZoom:false}).setView([36.3626,127.3360],13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      {maxZoom:19, attribution:"© OpenStreetMap"}).addTo(mapObj);
  }
  mapMarkers.forEach(mk=>mapObj.removeLayer(mk)); mapMarkers=[];
  const pts=[];
  curList.forEach(m=>{
    const ok=m.access.wheelchair===true;
    const color=ok?"#1E9E73":(m.access.verified?"#C98A3A":"#A593D6");
    const mk=L.circleMarker([m.lat,m.lng],{radius:8,color:"#fff",weight:2,fillColor:color,fillOpacity:.95}).addTo(mapObj);
    mk.bindPopup(`<b>${m.name}</b><br>${m.catMinor} · ${m.dong}<br>${ok?"♿ 휠체어 가능":(m.access.verified?"휠체어 어려움":"접근성 미확인")}<br><a href="#" onclick="window.__openDetail('${m.id}');return false;">상세보기 ›</a>`);
    mapMarkers.push(mk); pts.push([m.lat,m.lng]);
  });
  if(pts.length) mapObj.fitBounds(pts,{padding:[40,40],maxZoom:15});
  setTimeout(()=>mapObj.invalidateSize(),100);
}
window.__openDetail=id=>openDetail(id);

/* ---------- DETAIL ---------- */
function openDetail(id){
  const m=D.merchants.find(x=>x.id===id); if(!m)return;
  const a=m.access;
  const accCell=(label,val)=>{
    let mk="•",cls="acc-unk",txt="미확인";
    if(val===true){mk="✓";cls="acc-yes";txt="있음/가능";}
    else if(val===false){mk="✕";cls="acc-no";txt="없음/어려움";}
    return `<div class="acc-item ${cls}"><span class="mk">${mk}</span>${label}<br><small>${txt}</small></div>`;
  };
  const max=Math.max(...m.paySeries.map(s=>s.count));
  const trend=m.paySeries.map(s=>`<div class="col"><div class="bar" style="height:${Math.round(s.count/max*100)}%"></div><div class="lab">${s.month.slice(5)}월</div></div>`).join("");
  $("#detailBody").innerHTML=`
    <div class="detail-hd">
      <h2>${m.icon} ${m.name}</h2>
      <div class="sub">${m.catMinor} · ${m.sigungu} ${m.dong}</div>
      <div class="tags"><span class="chip">${m.giftCardType}</span>${a.wheelchair===true?'<span class="chip">♿ 휠체어 가능</span>':''}</div>
    </div>
    <div class="detail-sec"><h3>가맹점 정보</h3>
      <div class="kv"><span>주소</span><b>${m.addr}</b></div>
      <div class="kv"><span>전화</span><b>${m.phone}</b></div>
      <div class="kv"><span>지역사랑상품권</span><b>${m.giftCardType} 사용 가능</b></div>
      <div class="kv"><span>데이터 갱신</span><b>${m.updatedAt}</b></div>
    </div>
    <div class="detail-sec"><h3>결제 활성도 (지역사랑상품권 결제정보)</h3>
      <div class="kv"><span>최근월 결제건수</span><b>${m.payCount}건</b></div>
      <div class="kv"><span>최근월 결제금액</span><b>${won(m.payAmount)}원</b></div>
      <div class="trend">${trend}</div>
    </div>
    <div class="detail-sec"><h3>이동약자 접근성 ${a.verified?`<span class="chip ok">${a.source} · ${a.verifiedAt}</span>`:`<span class="chip unk">미확인</span>`}</h3>
      <div class="acc-grid">
        ${accCell("휠체어 접근",a.wheelchair)}
        ${accCell("출입문 단차 없음",a.stepFree)}
        ${accCell("경사로",a.ramp)}
        ${accCell("장애인 화장실",a.accessibleToilet)}
      </div>
    </div>
    <div class="detail-actions">
      <a class="btn-route" target="_blank" rel="noopener"
         href="https://map.kakao.com/link/to/${encodeURIComponent(m.name)},${m.lat},${m.lng}">길찾기</a>
      <button class="btn-report" id="goReport">접근성 제보</button>
    </div>`;
  $("#goReport").onclick=()=>openReport(m.id);
  show("detail");
}

/* ---------- REPORT ---------- */
function openReport(id){
  reportTargetId=id;
  const m=D.merchants.find(x=>x.id===id);
  $("#reportTarget").textContent = m? `${m.name} · ${m.dong}` : "";
  $("#reportForm").reset();
  show("report");
}
function submitReport(e){
  e.preventDefault();
  const f=e.target;
  const g=name=>{const el=f.querySelector(`input[name="${name}"]:checked`);return el?el.value:null;};
  const rep={};
  if(g("wheel")) rep.wheelchair = g("wheel")==="yes";
  if(g("step")) rep.stepFree = g("step")==="no";
  if(g("ramp")) rep.ramp = g("ramp")==="yes";
  if(g("toilet")) rep.accessibleToilet = g("toilet")==="yes";
  rep.memo=$("#reportMemo").value||"";
  rep._at="2026-06-08";
  const all=loadReports(); all[reportTargetId]=Object.assign(all[reportTargetId]||{},rep); saveReports(all);
  applyReports();
  toast("제보가 등록되었습니다. 감사합니다!");
  openDetail(reportTargetId);
}

/* ---------- DASHBOARD ---------- */
function barRow(lab,val,max,fmt){
  return `<div class="bar-row"><span class="lab">${lab}</span>
    <div class="bar-track"><div class="bar-fill" style="width:${max?Math.round(val/max*100):0}%"></div></div>
    <span class="val">${fmt?fmt(val):val}</span></div>`;
}
function renderDash(){
  // 동별 가맹점
  const byDong={}; D.merchants.forEach(m=>byDong[m.dong]=(byDong[m.dong]||0)+1);
  const de=Object.entries(byDong).sort((a,b)=>b[1]-a[1]);
  const dmax=Math.max(...de.map(x=>x[1]));
  $("#chartDong").innerHTML=de.map(([k,v])=>barRow(k,v,dmax)).join("");
  // 업종별 결제건수
  const byCat={}; D.merchants.forEach(m=>byCat[m.catMajor]=(byCat[m.catMajor]||0)+m.payCount);
  const ce=Object.entries(byCat).sort((a,b)=>b[1]-a[1]);
  const cmax=Math.max(...ce.map(x=>x[1]));
  $("#chartCat").innerHTML=ce.map(([k,v])=>barRow(k,v,cmax,won)).join("");
  // 접근성 도넛
  const tot=D.merchants.length;
  const wc=D.merchants.filter(m=>m.access.wheelchair===true).length;
  const hard=D.merchants.filter(m=>m.access.verified&&m.access.wheelchair!==true).length;
  const unk=tot-wc-hard;
  const p=(n)=>Math.round(n/tot*360);
  const g=`conic-gradient(#1E9E73 0 ${p(wc)}deg,#C98A3A ${p(wc)}deg ${p(wc)+p(hard)}deg,#D8D2EC ${p(wc)+p(hard)}deg 360deg)`;
  $("#chartAcc").innerHTML=`<div class="donut" style="background:${g}"></div>
    <div class="legend">
      <div><i style="background:#1E9E73"></i>휠체어 가능 ${wc}곳 (${Math.round(wc/tot*100)}%)</div>
      <div><i style="background:#C98A3A"></i>접근 어려움 ${hard}곳</div>
      <div><i style="background:#D8D2EC"></i>미확인 ${unk}곳</div>
    </div>`;
  // 월별 추이(합계)
  const months={}; D.merchants.forEach(m=>m.paySeries.forEach(s=>months[s.month]=(months[s.month]||0)+s.count));
  const me=Object.entries(months).sort();
  const mmax=Math.max(...me.map(x=>x[1]));
  $("#chartTrend").innerHTML=me.map(([k,v])=>barRow(k.slice(5)+"월",v,mmax,won)).join("");
}

/* ---------- misc ---------- */
let toastT=null;
function toast(msg){
  let t=$(".toast"); if(t)t.remove();
  t=document.createElement("div"); t.className="toast"; t.textContent=msg; document.body.appendChild(t);
  clearTimeout(toastT); toastT=setTimeout(()=>t.remove(),2200);
}

/* ---------- wire up ---------- */
$("#searchForm").addEventListener("submit",e=>{e.preventDefault();runFilter();});
$("#tabList").onclick=()=>setListTab("list");
$("#tabMap").onclick=()=>setListTab("map");
$("#reportForm").addEventListener("submit",submitReport);
$("#backBtn").onclick=goBack;
$$(".tabbar button").forEach(b=>b.onclick=()=>{ const n=b.dataset.nav; if(n==="list"&&!curList.length)runFilter(); else show(n); });
$("#a11yToggle").onclick=function(){ const on=!document.body.classList.contains("a11y");
  document.body.classList.toggle("a11y",on); this.setAttribute("aria-pressed",on);
  if(mapObj)setTimeout(()=>mapObj.invalidateSize(),200); };

async function boot(){
  if(window.LP_API && LP_API.liveEnabled()){
    try{
      const live=await LP_API.load();
      if(live && live.length){ D.merchants=live; applyReports(); toast("실데이터(조폐공사 OpenAPI) "+live.length+"건 로드"); }
    }catch(e){ console.error(e); }
  }
  initHome();
  const h=location.hash.replace("#","");
  if(h==="admin") show("admin");
  else if(h==="list") runFilter();
  else show("home");
}
boot();
})();
